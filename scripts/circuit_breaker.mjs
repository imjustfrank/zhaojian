import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const DEFAULT_STATE_FILE = path.join(ROOT, '.agents', '.circuit_breaker.json')
const DEFAULT_BOARD_FILE = path.join(ROOT, 'kanban', 'BOARD.md')
const MAX_CONSECUTIVE_FAILURES = 3

/**
 * Compute a stable short fingerprint from failure step + log text.
 * @param {string} step
 * @param {string} logText
 * @returns {{ fingerprint: string; summary: string }}
 */
export function extractErrorFingerprint(step, logText) {
  const lines = logText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const keyLine =
    lines.find((l) => /error|fail|exception|violation|TS\d{4}|ARCH-\d{2}/i.test(l)) ??
    lines.at(-1) ??
    'unknown error'
  const normalized = keyLine.replace(/\d+ms|\b\d{4}-\d{2}-\d{2}T[\d:.]+Z\b/g, '').trim()
  const fingerprint = crypto
    .createHash('sha256')
    .update(`${step}::${normalized}`)
    .digest('hex')
    .slice(0, 12)
  return { fingerprint, summary: keyLine.slice(0, 160) }
}

/**
 * Append a blocked entry under "## Blocked" in kanban/BOARD.md.
 * @param {string} boardFile
 * @param {string} cardId
 * @param {string} step
 * @param {string} fingerprint
 * @param {string} summary
 */
export function appendBlockedToBoard(boardFile, cardId, step, fingerprint, summary) {
  if (!fs.existsSync(boardFile)) return
  const content = fs.readFileSync(boardFile, 'utf8')
  const entry = `- **\`${cardId}\` 熔断停机**（步骤：${step}｜指纹：\`${fingerprint}\`）：${summary}`
  if (content.includes(fingerprint)) return

  const marker = '## Blocked\n'
  const idx = content.indexOf(marker)
  if (idx === -1) return

  const before = content.slice(0, idx + marker.length)
  const after = content.slice(idx + marker.length).replace(/^- \*\(暂无卡点\)\*\n?/m, '')
  fs.writeFileSync(boardFile, `${before}${entry}\n${after}`, 'utf8')
}

/**
 * Record a gate failure and return { tripped: boolean, count: number, fingerprint: string }.
 * @param {{ cardId: string; step: string; logText: string; stateFile?: string; boardFile?: string }} opts
 */
export function recordFailure(opts) {
  const stateFile = opts.stateFile ?? DEFAULT_STATE_FILE
  const boardFile = opts.boardFile ?? DEFAULT_BOARD_FILE
  fs.mkdirSync(path.dirname(stateFile), { recursive: true })

  /** @type {Record<string, { fingerprint: string; count: number; step: string }>} */
  const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {}
  const { fingerprint, summary } = extractErrorFingerprint(opts.step, opts.logText)
  const prev = state[opts.cardId]
  const count = prev && prev.fingerprint === fingerprint ? prev.count + 1 : 1

  state[opts.cardId] = { fingerprint, count, step: opts.step }
  fs.writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8')

  if (count >= MAX_CONSECUTIVE_FAILURES) {
    appendBlockedToBoard(boardFile, opts.cardId, opts.step, fingerprint, summary)
    return { tripped: true, count, fingerprint, summary }
  }
  return { tripped: false, count, fingerprint, summary }
}

/**
 * Reset circuit breaker counter for a card after all gates pass.
 * @param {string} cardId
 * @param {string} stateFile
 */
export function resetCard(cardId, stateFile = DEFAULT_STATE_FILE) {
  if (!fs.existsSync(stateFile)) return
  /** @type {Record<string, unknown>} */
  const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  if (cardId in state) {
    delete state[cardId]
    fs.writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  }
}

function parseArgs(argv) {
  /** @type {Record<string, string>} */
  const parsed = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg?.startsWith('--')) {
      const next = argv[i + 1]
      if (next && !next.startsWith('--')) {
        parsed[arg.slice(2)] = next
        i += 1
      }
    }
  }
  return parsed
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cmd = process.argv[2]
  const args = parseArgs(process.argv.slice(3))
  const cardId = args.card ?? ''

  if (cmd === 'reset' && cardId) {
    resetCard(cardId)
    process.exit(0)
  }

  if (cmd === 'record' && cardId) {
    const step = args.step ?? 'unknown'
    const logFile = args['log-file'] ?? ''
    const logText = logFile && fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : ''
    const res = recordFailure({ cardId, step, logText })
    if (res.tripped) {
      console.error(
        `[circuit_breaker] 熔断触发！卡片 ${cardId} 同一报错指纹 (${res.fingerprint}) 连续失败 ${res.count} 次，已写入 kanban/BOARD.md 的 Blocked 列，请人工介入。`,
      )
      process.exit(2)
    }
    console.error(
      `[circuit_breaker] 卡片 ${cardId} 失败计数 ${res.count}/${MAX_CONSECUTIVE_FAILURES}（指纹：${res.fingerprint}）`,
    )
    process.exit(0)
  }

  console.error(
    'Usage: circuit_breaker.mjs <record|reset> --card <CARD-ID> [--step <STEP> --log-file <PATH>]',
  )
  process.exit(1)
}
