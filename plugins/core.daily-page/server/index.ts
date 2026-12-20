import type { ChatMessage, DailyPage, MoodEntry } from '@zhaojian/shared/types'
import type { Context } from 'cordis'

export const name = 'core.daily-page'
export const inject = ['storage', 'ai', 'connection']

export interface DailyPageResponse {
  date: string
  page: DailyPage | null
  docRelPath: string
  moodCount: number
  chatCount: number
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const MOOD_LABELS: Record<MoodEntry['level'], string> = {
  1: '😞 郁闷',
  2: '😕 有点低落',
  3: '😐 一般',
  4: '🙂 不错',
  5: '😄 开心',
}

function formatDate(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function renderDailyPageMarkdown(page: DailyPage): string {
  const lines: string[] = [`# 今日一页 · ${page.date}`, '']
  if (page.moodFlow.length > 0) {
    lines.push('## 今日心情流动')
    for (const m of page.moodFlow) {
      const tags = m.tags.length > 0 ? ` [${m.tags.join(' / ')}]` : ''
      const note = m.note ? `（${m.note}）` : ''
      lines.push(`- ${formatTime(m.recordedAt)} ${MOOD_LABELS[m.level]}${tags}${note}`)
    }
    lines.push('')
  }
  if (page.highlights.length > 0) {
    lines.push('## 今日发生了什么')
    for (const item of page.highlights) {
      lines.push(`- ${item}`)
    }
    lines.push('')
  }
  lines.push('## 今日觉察', page.reflection, '')
  if (page.wisdomMapping) {
    lines.push('## 智慧映照', page.wisdomMapping, '')
  }
  lines.push('## 一句话回应', `> ${page.mirrorReply}`, '')
  return `${lines.join('\n')}`
}

function buildMoodSummary(moods: readonly MoodEntry[]): string {
  if (moods.length === 0) return ''
  return moods
    .map((m) => {
      const note = m.note ? `（${m.note}）` : ''
      return `${formatTime(m.recordedAt)} ${MOOD_LABELS[m.level]}${note}`
    })
    .join('；')
}

function extractHighlights(
  moods: readonly MoodEntry[],
  userMessages: readonly ChatMessage[],
): string[] {
  const items: string[] = []
  for (const msg of userMessages) {
    const clean = msg.content.trim().replace(/\s+/g, ' ')
    if (clean) {
      items.push(clean.length > 60 ? `${clean.slice(0, 60)}…` : clean)
    }
  }
  for (const m of moods) {
    if (m.note?.trim()) {
      items.push(`心情随记：${m.note.trim()}`)
    }
  }
  return items.slice(0, 6)
}

function buildReflectionAndReply(
  moods: readonly MoodEntry[],
  userMessages: readonly ChatMessage[],
): { reflection: string; mirrorReply: string } {
  if (moods.length === 0 && userMessages.length === 0) {
    return {
      reflection:
        '今天是安静留白的一天，没有写下文字，也没有强迫自己记录什么。留白本身也是生活的呼吸。',
      mirrorReply: '不需要每天都留下脚印，此刻安好就足够。',
    }
  }
  if (userMessages.length === 0 && moods.length > 0) {
    const hasLow = moods.some((m) => m.level <= 2)
    return {
      reflection: hasLow
        ? `今天轻轻点下了 ${moods.length} 次心情，心里有过一点沉重或疲惫。能如实承认这份低落，本身就是温柔的觉察。`
        : `今天记录了 ${moods.length} 次心情，虽然没有长谈，但你依然留心观照着此刻的状态。`,
      mirrorReply: hasLow ? '辛苦了，今晚先好好歇一歇。' : '轻轻记下的一笔，也是对自己的一份照顾。',
    }
  }
  return {
    reflection: `今天一共留下了 ${userMessages.length} 段随心倾诉${moods.length > 0 ? `与 ${moods.length} 次心情轨迹` : ''}。把心里翻涌的念头摊开在纸面上时，许多紧绷已经在不知不觉间松开了几分。`,
    mirrorReply: '念头经过了，你也安稳地走过了今天。',
  }
}

export function apply(ctx: Context): void {
  const getDayMaterials = (date: string) => {
    const yearMonth = date.slice(0, 7)
    const moods = ctx.storage
      .listMoodsByMonth(yearMonth)
      .filter((entry) => formatDate(entry.recordedAt) === date)
    const messages = ctx.storage
      .listChatMessagesByDate(date)
      .filter((m) => !m.skipped && m.role === 'user')
    return { moods, userMessages: messages }
  }

  ctx.connection.registerRpc(ctx, name, 'dailyPage.get', (params): DailyPageResponse => {
    const raw = (params ?? {}) as { date?: string }
    const date = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
    const page = ctx.storage.getDailyPage(date) ?? null
    const { moods, userMessages } = getDayMaterials(date)
    return {
      date,
      page,
      docRelPath: `plugins/${name}/${date}.md`,
      moodCount: moods.length,
      chatCount: userMessages.length,
    }
  })

  ctx.connection.registerRpc(
    ctx,
    name,
    'dailyPage.generate',
    async (params): Promise<DailyPageResponse> => {
      const raw = (params ?? {}) as { date?: string; force?: boolean }
      const date = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
      const { moods, userMessages } = getDayMaterials(date)

      if (!raw.force) {
        const cached = ctx.storage.getDailyPage(date)
        if (cached) {
          return {
            date,
            page: cached,
            docRelPath: `plugins/${name}/${date}.md`,
            moodCount: moods.length,
            chatCount: userMessages.length,
          }
        }
      }

      const highlights = extractHighlights(moods, userMessages)
      const moodSummary = buildMoodSummary(moods)
      const conversationSummary = userMessages
        .map((m) => m.content.trim())
        .filter(Boolean)
        .join(' / ')
        .slice(0, 400)

      const { reflection, mirrorReply } = buildReflectionAndReply(moods, userMessages)

      // Weak dependency on wisdom.buddhism: gracefully omitted when disabled
      let wisdomMapping: string | undefined
      if (ctx.connection.hasRpc('wisdom.reflect')) {
        try {
          const res = (await ctx.connection.invokeUnary('wisdom.reflect', {
            date,
            moodSummary,
            highlights: highlights.join('；'),
            conversationSummary,
          })) as { text?: string }
          if (res?.text?.trim()) {
            wisdomMapping = res.text.trim()
          }
        } catch {
          // Graceful degradation if wisdom plugin fails
        }
      }

      const page: DailyPage = {
        date,
        moodFlow: moods,
        highlights,
        reflection,
        wisdomMapping,
        mirrorReply,
        generatedAt: Date.now(),
      }

      ctx.storage.saveDailyPage(page)
      ctx.storage.writePluginDocument(name, `${date}.md`, renderDailyPageMarkdown(page))

      return {
        date,
        page,
        docRelPath: `plugins/${name}/${date}.md`,
        moodCount: moods.length,
        chatCount: userMessages.length,
      }
    },
  )

  ctx.connection.registerRpc(ctx, name, 'dailyPage.listDates', (): string[] => {
    const docs = ctx.storage.listPluginDocuments(name)
    return docs
      .map((d) => d.relPath.replace(`plugins/${name}/`, '').replace(/\.md$/i, ''))
      .filter((d) => DATE_RE.test(d))
      .sort()
      .reverse()
  })
}
