import crypto from 'node:crypto'
import type { ChatMessage, StreamChunk } from '@zhaojian/shared/types'
import type { Context } from 'cordis'

export const name = 'capture.mind-chat'
export const inject = ['storage', 'ai', 'connection']

export interface MindAskQuestionView {
  id: string
  category: string
  moodHint: string
  text: string
  quickReplies: string[]
}

export interface MindAskStateView {
  date: string
  askedCount: number
  limit: number
  ended: boolean
  hasLowMood: boolean
  moodAvailable: boolean
  question: MindAskQuestionView | null
}

export interface ChatListResult {
  date: string
  messages: ChatMessage[]
  askState: MindAskStateView | null
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function formatDate(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

async function queryAskState(ctx: Context, date: string): Promise<MindAskStateView | null> {
  if (!ctx.connection.hasRpc('mindAsk.nextQuestion')) {
    return null
  }
  try {
    return (await ctx.connection.invokeUnary('mindAsk.nextQuestion', { date })) as MindAskStateView
  } catch {
    return null
  }
}

async function queryMoodHintText(ctx: Context, date: string): Promise<string> {
  if (!ctx.connection.hasRpc('mood.todaySummary')) {
    return ''
  }
  try {
    const summary = (await ctx.connection.invokeUnary('mood.todaySummary', { date })) as {
      summaryText?: string
    }
    return summary?.summaryText ?? ''
  } catch {
    return ''
  }
}

function buildFallbackReply(userText: string, hasLowMood: boolean): string {
  const snippet = userText.trim().slice(0, 24)
  if (hasLowMood) {
    return `我听见你提到「${snippet}」了。情绪沉一点没关系，先不用急着找答案，允许自己在这里缓一缓。`
  }
  return `谢谢你愿意把「${snippet}」轻轻写下来。这些念头被看见的这一刻，就已经多了一点松动的空间。`
}

function splitIntoChunks(text: string, size = 6): string[] {
  const chunks: string[] = []
  for (let i = 0; i < text.length; i += size) {
    chunks.push(text.slice(i, i + size))
  }
  return chunks
}

export function apply(ctx: Context): void {
  ctx.connection.registerRpc(ctx, name, 'chat.list', async (params): Promise<ChatListResult> => {
    const raw = (params ?? {}) as { date?: string }
    const date = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
    const allMessages = ctx.storage.listChatMessagesByDate(date)
    const visibleMessages = allMessages.filter((m) => !m.skipped)
    const askState = await queryAskState(ctx, date)
    return { date, messages: visibleMessages, askState }
  })

  ctx.connection.registerRpc(ctx, name, 'chat.delete', (params) => {
    const raw = (params ?? {}) as { id?: string }
    if (typeof raw.id !== 'string' || raw.id.trim().length === 0) {
      throw new Error('删除对话消息时必须提供有效的 id')
    }
    const id = raw.id.trim()
    return { id, deleted: ctx.storage.deleteChatMessage(id) }
  })

  ctx.connection.registerRpc(ctx, name, 'chat.skip', async (params) => {
    const raw = (params ?? {}) as { date?: string; questionId?: string }
    const date = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
    if (!ctx.connection.hasRpc('mindAsk.skipQuestion')) {
      return { date, askState: null }
    }
    const askState = (await ctx.connection.invokeUnary('mindAsk.skipQuestion', {
      date,
      questionId: raw.questionId,
    })) as MindAskStateView
    return { date, askState }
  })

  ctx.connection.registerRpc(ctx, name, 'chat.end', async (params) => {
    const raw = (params ?? {}) as { date?: string }
    const date = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
    let askState: MindAskStateView | null = null
    if (ctx.connection.hasRpc('mindAsk.endSession')) {
      askState = (await ctx.connection.invokeUnary('mindAsk.endSession', {
        date,
      })) as MindAskStateView
    }
    const messages = ctx.storage.listChatMessagesByDate(date).filter((m) => !m.skipped)
    return { date, messages, askState }
  })

  ctx.connection.registerStream(ctx, name, 'chat.send', async function* (params): AsyncGenerator<
    StreamChunk,
    void,
    void
  > {
    const raw = (params ?? {}) as {
      date?: string
      content?: string
      answeringQuestionId?: string
    }
    const content = typeof raw.content === 'string' ? raw.content.trim() : ''
    if (!content) {
      yield { type: 'error', error: '请先输入想说的话' }
      return
    }
    const date = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
    const now = Date.now()

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      sessionDate: date,
      role: 'user',
      content,
      questionId:
        typeof raw.answeringQuestionId === 'string' && raw.answeringQuestionId.trim()
          ? raw.answeringQuestionId.trim()
          : undefined,
      createdAt: now,
    }
    ctx.storage.insertChatMessage(userMessage)
    ctx.storage.insertSignal({
      id: crypto.randomUUID(),
      capturedAt: now,
      sourcePluginId: name,
      tier: 'L0',
      kind: 'subjective',
      content,
      rawMediaBurned: false,
    })

    const moodContext = await queryMoodHintText(ctx, date)
    const askState = await queryAskState(ctx, date)
    const recentHistory = ctx.storage
      .listChatMessagesByDate(date)
      .filter((m) => !m.skipped && (m.role === 'user' || m.role === 'assistant'))
      .slice(-8)

    let replyText = ''
    if (ctx.ai.isConfigured()) {
      try {
        const systemPrompt = [
          '你是「照见」里的温柔倾听者，用简洁、平实、不说教的中文回应用户此刻的倾诉（2~3 句以内）。',
          '不要主动抛出新的追问（下一道轻问题由系统确定性状态机单独呈现）。',
          moodContext ? `用户今日心情背景：${moodContext}` : '',
        ]
          .filter(Boolean)
          .join('\n')

        for await (const token of ctx.ai.streamChat(
          [
            { role: 'system', content: systemPrompt },
            ...recentHistory.map((m) => ({
              role: m.role as 'user' | 'assistant',
              content: m.content,
            })),
          ],
          { callerPluginId: name, privacyLevel: 'USER_CONFIGURED', temperature: 0.7 },
        )) {
          replyText += token
          yield { type: 'token', content: token }
        }
      } catch {
        // Graceful fallback if local/remote AI endpoint is unreachable
      }
    }

    if (!replyText.trim()) {
      const fallback = buildFallbackReply(content, Boolean(askState?.hasLowMood))
      for (const chunk of splitIntoChunks(fallback)) {
        replyText += chunk
        yield { type: 'token', content: chunk }
      }
    }

    const nextQuestion = askState && !askState.ended ? askState.question : null
    const fullAssistantText = nextQuestion
      ? `${replyText.trim()}\n\n${nextQuestion.text}`
      : replyText.trim()

    const assistantMessage: ChatMessage = {
      id: crypto.randomUUID(),
      sessionDate: date,
      role: 'assistant',
      content: fullAssistantText,
      questionId: nextQuestion?.id,
      quickReplies: nextQuestion?.quickReplies,
      createdAt: Date.now(),
    }
    ctx.storage.insertChatMessage(assistantMessage)

    const updatedAskState = await queryAskState(ctx, date)
    yield {
      type: 'event',
      event: 'message_saved',
      payload: {
        userMessage,
        assistantMessage,
        askState: updatedAskState,
      },
    }
    yield { type: 'done' }
  })
}
