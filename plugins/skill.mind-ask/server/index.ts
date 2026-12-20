import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { ChatMessage } from '@zhaojian/shared/types'
import type { Context } from 'cordis'
import YAML from 'yaml'

export const name = 'skill.mind-ask'
export const inject = ['storage', 'connection']

export interface MindAskQuestion {
  id: string
  category: string
  moodHint: 'any' | 'low' | 'calm' | 'bright'
  text: string
  quickReplies: string[]
}

export interface MindAskConfig {
  dailyQuestionLimit?: number | undefined
  questionsFile?: string | undefined
}

export interface MindAskState {
  date: string
  askedCount: number
  limit: number
  ended: boolean
  hasLowMood: boolean
  moodAvailable: boolean
  question: MindAskQuestion | null
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const END_MARKER_ID = '__session_ended__'

function formatDate(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function loadQuestionsFromYaml(filePath: string): MindAskQuestion[] {
  const raw = fs.readFileSync(filePath, 'utf8')
  const parsed = YAML.parse(raw) as { questions?: unknown }
  if (!parsed || !Array.isArray(parsed.questions)) {
    return []
  }
  const result: MindAskQuestion[] = []
  for (const item of parsed.questions) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Record<string, unknown>
    if (typeof obj.id !== 'string' || typeof obj.text !== 'string') continue
    const moodHint =
      obj.moodHint === 'low' || obj.moodHint === 'calm' || obj.moodHint === 'bright'
        ? obj.moodHint
        : 'any'
    const quickReplies = Array.isArray(obj.quickReplies)
      ? obj.quickReplies.filter((x): x is string => typeof x === 'string')
      : []
    result.push({
      id: obj.id,
      category: typeof obj.category === 'string' ? obj.category : 'daily',
      moodHint,
      text: obj.text,
      quickReplies,
    })
  }
  return result
}

/**
 * Pure deterministic state machine for "随心问":
 * - Hard cap: `dailyQuestionLimit` (0~5; 0 = listen only, never ask)
 * - No repeat for asked or skipped question IDs within the same day
 * - If user explicitly ended session, never ask again that day
 * - If `hasLowMood` is true, prioritize `moodHint === 'low'` caring questions first
 */
export function selectNextQuestion(params: {
  questions: readonly MindAskQuestion[]
  messages: readonly ChatMessage[]
  limit: number
  hasLowMood: boolean
}): {
  askedCount: number
  ended: boolean
  question: MindAskQuestion | null
} {
  const clampedLimit = Math.max(0, Math.min(5, Math.trunc(params.limit)))
  const ended = params.messages.some((m) => m.questionId === END_MARKER_ID)

  const seenQuestionIds = new Set<string>()
  const askedQuestionIds = new Set<string>()
  for (const m of params.messages) {
    if (!m.questionId || m.questionId === END_MARKER_ID) continue
    seenQuestionIds.add(m.questionId)
    if (!m.skipped) {
      askedQuestionIds.add(m.questionId)
    }
  }

  const askedCount = askedQuestionIds.size
  if (ended || clampedLimit === 0 || askedCount >= clampedLimit) {
    return { askedCount, ended: ended || askedCount >= clampedLimit, question: null }
  }

  const remaining = params.questions.filter((q) => !seenQuestionIds.has(q.id))
  if (remaining.length === 0) {
    return { askedCount, ended: true, question: null }
  }

  if (params.hasLowMood) {
    const caring = remaining.find((q) => q.moodHint === 'low')
    if (caring) {
      return { askedCount, ended: false, question: caring }
    }
  }

  const regular = remaining.find((q) => q.moodHint !== 'low') ?? remaining[0] ?? null
  return { askedCount, ended: false, question: regular }
}

async function resolveDailyLimit(ctx: Context, config?: MindAskConfig): Promise<number> {
  if (ctx.connection.hasRpc('settings.get')) {
    try {
      const settings = (await ctx.connection.invokeUnary('settings.get', {})) as {
        preferences?: { dailyQuestionLimit?: number }
      }
      if (typeof settings?.preferences?.dailyQuestionLimit === 'number') {
        return Math.max(0, Math.min(5, settings.preferences.dailyQuestionLimit))
      }
    } catch {
      // Fallback to plugin config
    }
  }
  return Math.max(0, Math.min(5, config?.dailyQuestionLimit ?? 5))
}

async function probeLowMood(
  ctx: Context,
  date: string,
): Promise<{ hasLowMood: boolean; moodAvailable: boolean }> {
  if (!ctx.connection.hasRpc('mood.todaySummary')) {
    return { hasLowMood: false, moodAvailable: false }
  }
  try {
    const summary = (await ctx.connection.invokeUnary('mood.todaySummary', { date })) as {
      hasLowMood?: boolean
    }
    return { hasLowMood: Boolean(summary?.hasLowMood), moodAvailable: true }
  } catch {
    return { hasLowMood: false, moodAvailable: false }
  }
}

export function apply(ctx: Context, config?: MindAskConfig): void {
  const pluginDir = path.resolve(import.meta.dirname, '..')
  const questionsPath = path.resolve(pluginDir, config?.questionsFile ?? './assets/questions.yaml')
  const questions = loadQuestionsFromYaml(questionsPath)

  const computeState = async (date: string, overrideLimit?: number): Promise<MindAskState> => {
    const limit =
      typeof overrideLimit === 'number'
        ? Math.max(0, Math.min(5, overrideLimit))
        : await resolveDailyLimit(ctx, config)
    const { hasLowMood, moodAvailable } = await probeLowMood(ctx, date)
    const messages = ctx.storage.listChatMessagesByDate(date)
    const next = selectNextQuestion({ questions, messages, limit, hasLowMood })
    return {
      date,
      askedCount: next.askedCount,
      limit,
      ended: next.ended,
      hasLowMood,
      moodAvailable,
      question: next.question,
    }
  }

  ctx.connection.registerRpc(ctx, name, 'mindAsk.nextQuestion', async (params) => {
    const raw = (params ?? {}) as { date?: string; limit?: number }
    const date = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
    return await computeState(date, raw.limit)
  })

  ctx.connection.registerRpc(ctx, name, 'mindAsk.skipQuestion', async (params) => {
    const raw = (params ?? {}) as { date?: string; questionId?: string; limit?: number }
    const date = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
    const current = await computeState(date, raw.limit)
    const targetId = raw.questionId ?? current.question?.id
    if (targetId) {
      ctx.storage.insertChatMessage({
        id: crypto.randomUUID(),
        sessionDate: date,
        role: 'system',
        content: '已跳过此问题',
        questionId: targetId,
        skipped: true,
        createdAt: Date.now(),
      })
    }
    return await computeState(date, raw.limit)
  })

  ctx.connection.registerRpc(ctx, name, 'mindAsk.endSession', async (params) => {
    const raw = (params ?? {}) as { date?: string; limit?: number }
    const date = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
    const existing = ctx.storage.listChatMessagesByDate(date)
    if (!existing.some((m) => m.questionId === END_MARKER_ID)) {
      ctx.storage.insertChatMessage({
        id: crypto.randomUUID(),
        sessionDate: date,
        role: 'system',
        content: '今日随心聊已轻轻收尾，随时想再说点什么我都在。',
        questionId: END_MARKER_ID,
        skipped: false,
        createdAt: Date.now(),
      })
    }
    return await computeState(date, raw.limit)
  })
}
