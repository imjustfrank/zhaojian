import fs from 'node:fs'
import path from 'node:path'
import type {
  ChatMessage,
  DailyPage,
  DocumentMeta,
  DocumentRecord,
  DocumentSyncResult,
  LifeSignal,
  MoodEntry,
} from '@zhaojian/shared/types'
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
  `
  CREATE TABLE IF NOT EXISTS documents (
    rel_path TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    mtime_ms REAL NOT NULL,
    size_bytes INTEGER NOT NULL,
    excerpt TEXT NOT NULL DEFAULT '',
    indexed_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_documents_mtime ON documents(mtime_ms DESC);
  `,
  `
  ALTER TABLE documents ADD COLUMN owner TEXT NOT NULL DEFAULT 'user';
  CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner);
  `,
]

const SKIP_SCAN_DIRS = new Set(['node_modules'])
const SAFE_PLUGIN_ID_RE = /^[a-zA-Z0-9._-]+$/

function toPosixRelPath(raw: string): string {
  return raw.replaceAll('\\', '/').replace(/^\/+/, '')
}

function assertValidPluginId(pluginId: string): void {
  if (!SAFE_PLUGIN_ID_RE.test(pluginId) || pluginId.includes('..')) {
    throw new Error(`非法插件 ID: ${pluginId}`)
  }
}

function extractTitleAndExcerpt(
  relPath: string,
  content: string,
): {
  title: string
  excerpt: string
} {
  const headingMatch = content.match(/^\s*#\s+(.+?)\s*$/m)
  const fallbackTitle = path.posix.basename(relPath, path.posix.extname(relPath))
  const title = headingMatch?.[1]?.trim() || fallbackTitle

  const plain = content
    .replace(/^---[\s\S]*?---\s*/m, '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/[`*_~>[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return {
    title,
    excerpt: plain.slice(0, 160),
  }
}

export interface StorageOptions {
  dataDir: string
  userDocsDir: string
  pluginDocsDir: string
  dbPath?: string | undefined
}

/**
 * Local-first hybrid storage service:
 * - Structured interaction data (moods, chat, signals, daily pages): SQLite is Single Source of Truth.
 * - Long-form Markdown documents: cleanly separated into two namespaces:
 *   1. `user/...` -> `userDocsDir` (default `~/.zhaojian/docs/user`, or user's existing MD folder in-place)
 *   2. `plugins/<plugin-id>/...` -> `pluginDocsDir/<plugin-id>` (`~/.zhaojian/docs/plugins/<plugin-id>`)
 *   SQLite `documents` table stores lightweight metadata index synced on startup, in-app writes, and explicit refresh.
 */
export class StorageService extends Service {
  private readonly db: Database.Database
  readonly dataDir: string
  readonly pluginDocsDir: string
  private userDocsDir: string

  constructor(ctx: Context, options: StorageOptions) {
    super(ctx, 'storage')
    this.dataDir = path.resolve(options.dataDir)
    this.userDocsDir = path.resolve(options.userDocsDir)
    this.pluginDocsDir = path.resolve(options.pluginDocsDir)
    fs.mkdirSync(this.dataDir, { recursive: true })
    fs.mkdirSync(this.userDocsDir, { recursive: true })
    fs.mkdirSync(this.pluginDocsDir, { recursive: true })

    const dbPath = options.dbPath ?? path.join(this.dataDir, 'zhaojian.db')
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

  /**
   * Allocate an isolated private data directory for a plugin under `<dataDir>/plugins/<pluginId>`.
   */
  getPluginDataDir(pluginId: string): string {
    assertValidPluginId(pluginId)
    const dir = path.join(this.dataDir, 'plugins', pluginId)
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }

  getUserDocsDir(): string {
    return this.userDocsDir
  }

  getPluginDocsDir(): string {
    return this.pluginDocsDir
  }

  setUserDocsDir(nextDir: string): DocumentSyncResult {
    const resolved = path.resolve(nextDir)
    fs.mkdirSync(resolved, { recursive: true })
    if (resolved !== this.userDocsDir) {
      this.userDocsDir = resolved
      this.db.prepare("DELETE FROM documents WHERE owner = 'user'").run()
    }
    return this.syncDocumentIndex()
  }

  private resolveSafeDocPath(relPath: string): {
    normalizedRel: string
    owner: string
    absPath: string
  } {
    const normalizedRel = toPosixRelPath(relPath.trim())
    if (
      !normalizedRel ||
      normalizedRel.includes('\0') ||
      !normalizedRel.toLowerCase().endsWith('.md')
    ) {
      throw new Error(`非法 Markdown 文档路径: ${relPath}`)
    }

    const segments = normalizedRel.split('/')
    if (segments.some((s) => s === '' || s === '.' || s === '..')) {
      throw new Error(`非法 Markdown 文档路径: ${relPath}`)
    }

    let owner: string
    let baseDir: string
    let innerRel: string

    if (segments[0] === 'user' && segments.length >= 2) {
      owner = 'user'
      baseDir = this.userDocsDir
      innerRel = segments.slice(1).join('/')
    } else if (segments[0] === 'plugins' && segments.length >= 3) {
      const pluginId = segments[1]
      if (!pluginId) {
        throw new Error(`非法 Markdown 文档路径: ${relPath}`)
      }
      assertValidPluginId(pluginId)
      owner = pluginId
      baseDir = path.join(this.pluginDocsDir, pluginId)
      innerRel = segments.slice(2).join('/')
    } else {
      throw new Error(`文档路径必须位于 user/ 或 plugins/<plugin-id>/ 命名空间内: ${relPath}`)
    }

    const absPath = path.resolve(baseDir, innerRel)
    const rootPrefix = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`
    if (!absPath.startsWith(rootPrefix)) {
      throw new Error(`拒绝访问文档目录之外的路径: ${relPath}`)
    }

    return { normalizedRel, owner, absPath }
  }

  private upsertDocumentRow(meta: DocumentMeta): void {
    this.db
      .prepare(
        `INSERT INTO documents (rel_path, owner, title, mtime_ms, size_bytes, excerpt, indexed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(rel_path) DO UPDATE SET
           owner = excluded.owner,
           title = excluded.title,
           mtime_ms = excluded.mtime_ms,
           size_bytes = excluded.size_bytes,
           excerpt = excluded.excerpt,
           indexed_at = excluded.indexed_at`,
      )
      .run(
        meta.relPath,
        meta.owner,
        meta.title,
        meta.mtimeMs,
        meta.sizeBytes,
        meta.excerpt,
        meta.indexedAt,
      )
  }

  /**
   * Incremental metadata scan over `userDocsDir` (`user/...`) and `pluginDocsDir` (`plugins/<id>/...`).
   * Skips hidden directories (e.g. `.git`, `.obsidian`) and `node_modules`.
   */
  syncDocumentIndex(): DocumentSyncResult {
    fs.mkdirSync(this.userDocsDir, { recursive: true })
    fs.mkdirSync(this.pluginDocsDir, { recursive: true })

    const existingRows = this.db
      .prepare('SELECT rel_path, owner, mtime_ms, size_bytes FROM documents')
      .all() as Array<{ rel_path: string; owner: string; mtime_ms: number; size_bytes: number }>
    const existingMap = new Map(
      existingRows.map((row) => [
        row.rel_path,
        { owner: row.owner, mtimeMs: row.mtime_ms, sizeBytes: row.size_bytes },
      ]),
    )

    const seen = new Set<string>()
    let updated = 0
    const now = Date.now()

    const walkNamespace = (rootDir: string, prefix: string, owner: string): void => {
      if (!fs.existsSync(rootDir)) return
      const walk = (dir: string): void => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.name.startsWith('.') || SKIP_SCAN_DIRS.has(entry.name)) continue
          const full = path.join(dir, entry.name)
          if (entry.isDirectory()) {
            walk(full)
            continue
          }
          if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue

          const innerRel = toPosixRelPath(path.relative(rootDir, full))
          const relPath = `${prefix}/${innerRel}`
          seen.add(relPath)
          const stat = fs.statSync(full)
          const prev = existingMap.get(relPath)
          if (
            prev &&
            prev.owner === owner &&
            prev.mtimeMs === stat.mtimeMs &&
            prev.sizeBytes === stat.size
          ) {
            continue
          }
          const content = fs.readFileSync(full, 'utf8')
          const { title, excerpt } = extractTitleAndExcerpt(relPath, content)
          this.upsertDocumentRow({
            relPath,
            owner,
            title,
            mtimeMs: stat.mtimeMs,
            sizeBytes: stat.size,
            excerpt,
            indexedAt: now,
          })
          updated += 1
        }
      }
      walk(rootDir)
    }

    const tx = this.db.transaction(() => {
      walkNamespace(this.userDocsDir, 'user', 'user')

      for (const entry of fs.readdirSync(this.pluginDocsDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue
        if (!SAFE_PLUGIN_ID_RE.test(entry.name) || entry.name.includes('..')) continue
        const pluginId = entry.name
        walkNamespace(path.join(this.pluginDocsDir, pluginId), `plugins/${pluginId}`, pluginId)
      }

      let removed = 0
      const deleteStmt = this.db.prepare('DELETE FROM documents WHERE rel_path = ?')
      for (const relPath of existingMap.keys()) {
        if (!seen.has(relPath)) {
          deleteStmt.run(relPath)
          removed += 1
        }
      }
      return removed
    })

    const removed = tx()
    return {
      userDocsDir: this.userDocsDir,
      pluginDocsDir: this.pluginDocsDir,
      total: seen.size,
      updated,
      removed,
    }
  }

  listDocuments(owner?: string): DocumentMeta[] {
    const rows = (
      owner
        ? this.db
            .prepare('SELECT * FROM documents WHERE owner = ? ORDER BY mtime_ms DESC, rel_path ASC')
            .all(owner)
        : this.db.prepare('SELECT * FROM documents ORDER BY mtime_ms DESC, rel_path ASC').all()
    ) as Array<Record<string, unknown>>

    return rows.map((row) => ({
      relPath: String(row.rel_path),
      owner: String(row.owner ?? 'user'),
      title: String(row.title),
      mtimeMs: Number(row.mtime_ms),
      sizeBytes: Number(row.size_bytes),
      excerpt: String(row.excerpt ?? ''),
      indexedAt: Number(row.indexed_at),
    }))
  }

  readDocument(relPath: string): DocumentRecord {
    const { normalizedRel, owner, absPath } = this.resolveSafeDocPath(relPath)
    if (!fs.existsSync(absPath)) {
      this.db.prepare('DELETE FROM documents WHERE rel_path = ?').run(normalizedRel)
      throw new Error(`未找到 Markdown 文档: ${normalizedRel}`)
    }
    const stat = fs.statSync(absPath)
    const content = fs.readFileSync(absPath, 'utf8')
    const { title, excerpt } = extractTitleAndExcerpt(normalizedRel, content)
    const meta: DocumentMeta = {
      relPath: normalizedRel,
      owner,
      title,
      mtimeMs: stat.mtimeMs,
      sizeBytes: stat.size,
      excerpt,
      indexedAt: Date.now(),
    }
    this.upsertDocumentRow(meta)
    return { ...meta, content }
  }

  writeDocument(relPath: string, content: string): DocumentRecord {
    const { normalizedRel, owner, absPath } = this.resolveSafeDocPath(relPath)
    fs.mkdirSync(path.dirname(absPath), { recursive: true })
    fs.writeFileSync(absPath, content, 'utf8')
    const stat = fs.statSync(absPath)
    const { title, excerpt } = extractTitleAndExcerpt(normalizedRel, content)
    const meta: DocumentMeta = {
      relPath: normalizedRel,
      owner,
      title,
      mtimeMs: stat.mtimeMs,
      sizeBytes: stat.size,
      excerpt,
      indexedAt: Date.now(),
    }
    this.upsertDocumentRow(meta)
    return { ...meta, content }
  }

  deleteDocument(relPath: string): boolean {
    const { normalizedRel, absPath } = this.resolveSafeDocPath(relPath)
    let existed = false
    if (fs.existsSync(absPath)) {
      fs.rmSync(absPath)
      existed = true
    }
    const res = this.db.prepare('DELETE FROM documents WHERE rel_path = ?').run(normalizedRel)
    return existed || res.changes > 0
  }

  /** Plugin-scoped Markdown helpers (strictly isolated to `plugins/<pluginId>/`). */
  listPluginDocuments(pluginId: string): DocumentMeta[] {
    assertValidPluginId(pluginId)
    return this.listDocuments(pluginId)
  }

  readPluginDocument(pluginId: string, relPath: string): DocumentRecord {
    assertValidPluginId(pluginId)
    return this.readDocument(`plugins/${pluginId}/${toPosixRelPath(relPath)}`)
  }

  writePluginDocument(pluginId: string, relPath: string, content: string): DocumentRecord {
    assertValidPluginId(pluginId)
    return this.writeDocument(`plugins/${pluginId}/${toPosixRelPath(relPath)}`, content)
  }

  deletePluginDocument(pluginId: string, relPath: string): boolean {
    assertValidPluginId(pluginId)
    return this.deleteDocument(`plugins/${pluginId}/${toPosixRelPath(relPath)}`)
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
    const res = this.db.prepare('DELETE FROM mood_entries WHERE id = ?').run(id)
    return res.changes > 0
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

  deleteChatMessage(id: string): boolean {
    const res = this.db.prepare('DELETE FROM chat_messages WHERE id = ?').run(id)
    return res.changes > 0
  }

  saveDailyPage(page: DailyPage): void {
    this.db
      .prepare(
        `INSERT INTO daily_pages (date, payload_json, generated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(date) DO UPDATE SET payload_json = excluded.payload_json, generated_at = excluded.generated_at`,
      )
      .run(page.date, JSON.stringify(page), page.generatedAt)
  }

  getDailyPage(date: string): DailyPage | undefined {
    const row = this.db.prepare('SELECT payload_json FROM daily_pages WHERE date = ?').get(date) as
      | { payload_json: string }
      | undefined
    return row ? (JSON.parse(row.payload_json) as DailyPage) : undefined
  }
}
