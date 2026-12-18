import fs from 'node:fs'
import path from 'node:path'
import type { ChatMessage, DailyPage, LifeSignal, MoodEntry } from '@zhaojian/shared/types'
import Database from 'better-sqlite3'
import { type Context, Service } from 'cordis'

const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE IF NOT EXISTS life_signals (
    id TEXT PRIMARY KEY,
    captured_at INTEGER NOT NULL,
    time_range_start INTEGER,
    time_range_end INTEGER,
    source_plugin_id TEXT NOT NULL,
    tier TEXT NOT NULL,
    kind TEXT NOT NULL,
    content TEXT NOT NULL,
    reasoning_trace TEXT,
    mood_hint INTEGER,
    raw_media_burned INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_life_signals_captured_at ON life_signals(captured_at);

  CREATE TABLE IF NOT EXISTS mood_entries (
    id TEXT PRIMARY KEY,
    recorded_at INTEGER NOT NULL,
    level INTEGER NOT NULL,
    tags_json TEXT NOT NULL DEFAULT '[]',
    note TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_mood_entries_recorded_at ON mood_entries(recorded_at);

  CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    session_date TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    question_id TEXT,
    quick_replies_json TEXT,
    skipped INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_chat_messages_session_date ON chat_messages(session_date);

  CREATE TABLE IF NOT EXISTS daily_pages (
    date TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    generated_at INTEGER NOT NULL
  );
  `,
]

const MOOD_EMOJI: Record<number, string> = {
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

export interface StorageOptions {
  vaultDir: string
  dbPath?: string | undefined
}

/**
 * Local-first storage service:
 * - SQLite (`better-sqlite3`) is the Single Source of Truth
 * - Markdown Vault is a one-way idempotent write-through projection
 */
export class StorageService extends Service {
  private readonly db: Database.Database
  readonly vaultDir: string

  constructor(ctx: Context, options: StorageOptions) {
    super(ctx, 'storage')
    this.vaultDir = options.vaultDir
    fs.mkdirSync(this.vaultDir, { recursive: true })
    const dbPath = options.dbPath ?? path.join(this.vaultDir, 'data.db')
    this.db = new Database(dbPath)
    this.db.pragma('journal_mode = WAL')
    this.migrate()

    ctx.effect(() => () => {
      this.db.close()
    })
  }

  private migrate(): void {
    const currentVersion = Number(this.db.pragma('user_version', { simple: true }) ?? 0)
    for (let i = currentVersion; i < MIGRATIONS.length; i += 1) {
      const sql = MIGRATIONS[i]
      if (!sql) continue
      const tx = this.db.transaction(() => {
        this.db.exec(sql)
        this.db.pragma(`user_version = ${i + 1}`)
      })
      tx()
    }
  }

  insertSignal(signal: LifeSignal): void {
    const stmt = this.db.prepare(`
      INSERT INTO life_signals (
        id, captured_at, time_range_start, time_range_end,
        source_plugin_id, tier, kind, content, reasoning_trace, mood_hint, raw_media_burned
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    stmt.run(
      signal.id,
      signal.capturedAt,
      signal.timeRange?.start ?? null,
      signal.timeRange?.end ?? null,
      signal.sourcePluginId,
      signal.tier,
      signal.kind,
      signal.content,
      signal.reasoningTrace ?? null,
      signal.moodHint ?? null,
      signal.rawMediaBurned ? 1 : 0,
    )
  }

  listSignalsByDate(date: string): LifeSignal[] {
    const start = new Date(`${date}T00:00:00`).getTime()
    const end = new Date(`${date}T23:59:59.999`).getTime()
    const rows = this.db
      .prepare(
        'SELECT * FROM life_signals WHERE captured_at BETWEEN ? AND ? ORDER BY captured_at ASC',
      )
      .all(start, end) as Array<Record<string, unknown>>

    return rows.map((row) => ({
      id: String(row.id),
      capturedAt: Number(row.captured_at),
      timeRange:
        row.time_range_start !== null && row.time_range_end !== null
          ? { start: Number(row.time_range_start), end: Number(row.time_range_end) }
          : undefined,
      sourcePluginId: String(row.source_plugin_id),
      tier: row.tier as LifeSignal['tier'],
      kind: row.kind as LifeSignal['kind'],
      content: String(row.content),
      reasoningTrace: row.reasoning_trace ? String(row.reasoning_trace) : undefined,
      moodHint: row.mood_hint !== null ? Number(row.mood_hint) : undefined,
      rawMediaBurned: Number(row.raw_media_burned) === 1,
    }))
  }

  insertMood(entry: MoodEntry): void {
    const stmt = this.db.prepare(`
      INSERT INTO mood_entries (id, recorded_at, level, tags_json, note)
      VALUES (?, ?, ?, ?, ?)
    `)
    stmt.run(
      entry.id,
      entry.recordedAt,
      entry.level,
      JSON.stringify(entry.tags),
      entry.note ?? null,
    )
    this.projectMonthMoodsMarkdown(formatDate(entry.recordedAt).slice(0, 7))
  }

  listMoodsByMonth(yearMonth: string): MoodEntry[] {
    const start = new Date(`${yearMonth}-01T00:00:00`).getTime()
    const [yearStr, monthStr] = yearMonth.split('-')
    const nextMonth = new Date(Number(yearStr), Number(monthStr), 1).getTime()
    const rows = this.db
      .prepare(
        'SELECT * FROM mood_entries WHERE recorded_at >= ? AND recorded_at < ? ORDER BY recorded_at ASC',
      )
      .all(start, nextMonth) as Array<Record<string, unknown>>

    return rows.map((row) => ({
      id: String(row.id),
      recordedAt: Number(row.recorded_at),
      level: Number(row.level) as MoodEntry['level'],
      tags: JSON.parse(String(row.tags_json)) as string[],
      note: row.note ? String(row.note) : undefined,
    }))
  }

  deleteMood(id: string): boolean {
    const row = this.db.prepare('SELECT recorded_at FROM mood_entries WHERE id = ?').get(id) as
      | { recorded_at: number }
      | undefined
    if (!row) return false
    this.db.prepare('DELETE FROM mood_entries WHERE id = ?').run(id)
    this.projectMonthMoodsMarkdown(formatDate(row.recorded_at).slice(0, 7))
    return true
  }

  insertChatMessage(msg: ChatMessage): void {
    const stmt = this.db.prepare(`
      INSERT INTO chat_messages (
        id, session_date, role, content, question_id, quick_replies_json, skipped, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    stmt.run(
      msg.id,
      msg.sessionDate,
      msg.role,
      msg.content,
      msg.questionId ?? null,
      msg.quickReplies ? JSON.stringify(msg.quickReplies) : null,
      msg.skipped ? 1 : 0,
      msg.createdAt,
    )
  }

  listChatMessagesByDate(sessionDate: string): ChatMessage[] {
    const rows = this.db
      .prepare('SELECT * FROM chat_messages WHERE session_date = ? ORDER BY created_at ASC')
      .all(sessionDate) as Array<Record<string, unknown>>
    return rows.map((row) => ({
      id: String(row.id),
      sessionDate: String(row.session_date),
      role: row.role as ChatMessage['role'],
      content: String(row.content),
      questionId: row.question_id ? String(row.question_id) : undefined,
      quickReplies: row.quick_replies_json
        ? (JSON.parse(String(row.quick_replies_json)) as string[])
        : undefined,
      skipped: Number(row.skipped) === 1,
      createdAt: Number(row.created_at),
    }))
  }

  saveDailyPage(page: DailyPage): void {
    this.db
      .prepare(
        `INSERT INTO daily_pages (date, payload_json, generated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(date) DO UPDATE SET payload_json = excluded.payload_json, generated_at = excluded.generated_at`,
      )
      .run(page.date, JSON.stringify(page), page.generatedAt)
    this.projectDailyPageMarkdown(page)
  }

  getDailyPage(date: string): DailyPage | undefined {
    const row = this.db.prepare('SELECT payload_json FROM daily_pages WHERE date = ?').get(date) as
      | { payload_json: string }
      | undefined
    return row ? (JSON.parse(row.payload_json) as DailyPage) : undefined
  }

  /** One-way idempotent Markdown projection for monthly mood entries. */
  projectMonthMoodsMarkdown(yearMonth: string): string {
    const entries = this.listMoodsByMonth(yearMonth)
    const dir = path.join(this.vaultDir, 'moods')
    fs.mkdirSync(dir, { recursive: true })
    const filePath = path.join(dir, `${yearMonth}.md`)

    const lines = [`# 心情记录 · ${yearMonth}`, '']
    if (entries.length === 0) {
      lines.push('*本月暂无记录*')
    } else {
      for (const e of entries) {
        const tagPart = e.tags.length > 0 ? ` [${e.tags.join(' / ')}]` : ''
        const notePart = e.note ? ` — ${e.note}` : ''
        lines.push(
          `- **${formatDate(e.recordedAt)} ${formatTime(e.recordedAt)}** ${MOOD_EMOJI[e.level] ?? e.level}${tagPart}${notePart}`,
        )
      }
    }
    fs.writeFileSync(filePath, `${lines.join('\n')}\n`, 'utf8')
    return filePath
  }

  /** One-way idempotent Markdown projection for DailyPage. */
  projectDailyPageMarkdown(page: DailyPage): string {
    const dir = path.join(this.vaultDir, 'daily')
    fs.mkdirSync(dir, { recursive: true })
    const filePath = path.join(dir, `${page.date}.md`)

    const lines: string[] = [`# 今日一页 · ${page.date}`, '']
    if (page.moodFlow.length > 0) {
      lines.push('## 今日心情流动')
      for (const m of page.moodFlow) {
        const note = m.note ? `（${m.note}）` : ''
        lines.push(`- ${formatTime(m.recordedAt)} ${MOOD_EMOJI[m.level] ?? m.level}${note}`)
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

    fs.writeFileSync(filePath, lines.join('\n'), 'utf8')
    return filePath
  }
}
