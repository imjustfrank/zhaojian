import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { MoodLogInputSchema } from '@zhaojian/shared/schemas'
import type { MoodEntry } from '@zhaojian/shared/types'
import type { Context } from 'cordis'

export const name = 'capture.mood-picker'
export const inject = ['storage', 'connection']

export const MOOD_LEVEL_LABELS: Readonly<Record<MoodEntry['level'], string>> = {
  1: '😞 郁闷',
  2: '😕 有点低落',
  3: '😐 一般',
  4: '🙂 不错',
  5: '😄 开心',
}

export interface MoodRecordInput {
  level: MoodEntry['level']
  tags?: string[] | undefined
  note?: string | undefined
  recordedAt?: number | undefined
}

export interface MoodListInput {
  yearMonth?: string | undefined
}

export interface MoodListResult {
  yearMonth: string
  entries: MoodEntry[]
}

export interface MoodDeleteInput {
  id: string
  yearMonth?: string | undefined
}

export interface MoodDeleteResult {
  id: string
  deleted: boolean
}

export interface TodayMoodSummary {
  date: string
  count: number
  latestLevel?: MoodEntry['level'] | undefined
  latestLabel?: string | undefined
  hasLowMood: boolean
  entries: MoodEntry[]
  summaryText: string
}

const YEAR_MONTH_RE = /^\d{4}-\d{2}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function formatDate(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatYearMonth(ts: number): string {
  return formatDate(ts).slice(0, 7)
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

/**
 * Unidirectional idempotent projection from SQLite (via ctx.storage) to
 * `<vaultDir>/mood/YYYY-MM.md`.
 */
export function exportMonthMoodsMarkdown(
  storage: Pick<Context['storage'], 'vaultDir' | 'listMoodsByMonth'>,
  yearMonth: string,
): string {
  if (!YEAR_MONTH_RE.test(yearMonth)) {
    throw new Error(`无效的月份格式: ${yearMonth}，请使用 YYYY-MM`)
  }
  const entries = storage.listMoodsByMonth(yearMonth)
  const dir = path.join(storage.vaultDir, 'mood')
  fs.mkdirSync(dir, { recursive: true })
  const filePath = path.join(dir, `${yearMonth}.md`)

  const lines: string[] = [`# 心情记录 · ${yearMonth}`, '']
  if (entries.length === 0) {
    lines.push('*本月暂无记录*')
  } else {
    for (const entry of entries) {
      const tagPart = entry.tags.length > 0 ? ` [${entry.tags.join(' / ')}]` : ''
      const notePart = entry.note ? ` — ${entry.note}` : ''
      lines.push(
        `- **${formatDate(entry.recordedAt)} ${formatTime(entry.recordedAt)}** ${MOOD_LEVEL_LABELS[entry.level]}${tagPart}${notePart}`,
      )
    }
  }

  fs.writeFileSync(filePath, `${lines.join('\n')}\n`, 'utf8')
  return filePath
}

function buildTodayMoodSummary(
  storage: Pick<Context['storage'], 'listMoodsByMonth'>,
  dateStr: string,
): TodayMoodSummary {
  const yearMonth = dateStr.slice(0, 7)
  const entries = storage
    .listMoodsByMonth(yearMonth)
    .filter((entry) => formatDate(entry.recordedAt) === dateStr)

  const latest = entries[entries.length - 1]
  const hasLowMood = entries.some((entry) => entry.level <= 2)

  const summaryText =
    entries.length === 0
      ? '今日尚未记录心情。'
      : `今日共记录 ${entries.length} 次心情：${entries
          .map((e) => {
            const note = e.note ? `（${e.note}）` : ''
            return `${formatTime(e.recordedAt)} ${MOOD_LEVEL_LABELS[e.level]}${note}`
          })
          .join('；')}。`

  return {
    date: dateStr,
    count: entries.length,
    latestLevel: latest?.level,
    latestLabel: latest ? MOOD_LEVEL_LABELS[latest.level] : undefined,
    hasLowMood,
    entries,
    summaryText,
  }
}

/**
 * 心情点选后端插件（LOCAL_ONLY）：
 * - 通过 ctx.storage 读写 SQLite 唯一真相源，并单向幂等导出 `mood/YYYY-MM.md`
 * - 注册 mood.record / mood.list / mood.delete / mood.todaySummary RPC（由 ctx.effect 自动 LIFO 注销）
 */
export function apply(ctx: Context): void {
  const entryMonthIndex = new Map<string, string>()

  ctx.effect(() => () => {
    entryMonthIndex.clear()
  })

  ctx.connection.registerRpc(ctx, name, 'mood.record', (params) => {
    const raw = (params ?? {}) as Record<string, unknown>
    const parsed = MoodLogInputSchema.parse({
      level: raw.level,
      tags: raw.tags,
      note: raw.note,
    })

    let recordedAt = Date.now()
    if (raw.recordedAt !== undefined) {
      if (
        typeof raw.recordedAt !== 'number' ||
        !Number.isFinite(raw.recordedAt) ||
        raw.recordedAt <= 0
      ) {
        throw new Error('recordedAt 必须为正整数时间戳')
      }
      recordedAt = Math.trunc(raw.recordedAt)
    }

    const cleanedTags = parsed.tags.map((t) => t.trim()).filter((t) => t.length > 0)
    const cleanedNote = parsed.note?.trim()
    const entry: MoodEntry = {
      id: crypto.randomUUID(),
      recordedAt,
      level: parsed.level,
      tags: cleanedTags,
      note: cleanedNote && cleanedNote.length > 0 ? cleanedNote : undefined,
    }

    ctx.storage.insertMood(entry)
    const yearMonth = formatYearMonth(entry.recordedAt)
    entryMonthIndex.set(entry.id, yearMonth)
    exportMonthMoodsMarkdown(ctx.storage, yearMonth)

    ctx.emit('mood:logged', {
      id: entry.id,
      level: entry.level,
      recordedAt: entry.recordedAt,
    })

    return entry
  })

  ctx.connection.registerRpc(ctx, name, 'mood.list', (params): MoodListResult => {
    const raw = (params ?? {}) as MoodListInput
    const yearMonth = raw.yearMonth ?? formatYearMonth(Date.now())
    if (!YEAR_MONTH_RE.test(yearMonth)) {
      throw new Error(`无效的月份格式: ${yearMonth}，请使用 YYYY-MM`)
    }
    const entries = ctx.storage.listMoodsByMonth(yearMonth)
    for (const entry of entries) {
      entryMonthIndex.set(entry.id, yearMonth)
    }
    return { yearMonth, entries }
  })

  ctx.connection.registerRpc(ctx, name, 'mood.delete', (params): MoodDeleteResult => {
    const raw = (params ?? {}) as Partial<MoodDeleteInput>
    if (typeof raw.id !== 'string' || raw.id.trim().length === 0) {
      throw new Error('删除心情记录时必须提供有效的 id')
    }
    const id = raw.id.trim()
    const targetMonth =
      raw.yearMonth && YEAR_MONTH_RE.test(raw.yearMonth)
        ? raw.yearMonth
        : (entryMonthIndex.get(id) ?? formatYearMonth(Date.now()))

    const deleted = ctx.storage.deleteMood(id)
    if (deleted) {
      entryMonthIndex.delete(id)
      exportMonthMoodsMarkdown(ctx.storage, targetMonth)
    }
    return { id, deleted }
  })

  ctx.connection.registerRpc(ctx, name, 'mood.todaySummary', (params): TodayMoodSummary => {
    const raw = (params ?? {}) as { date?: string | undefined }
    const dateStr = raw.date && DATE_RE.test(raw.date) ? raw.date : formatDate(Date.now())
    return buildTodayMoodSummary(ctx.storage, dateStr)
  })
}
