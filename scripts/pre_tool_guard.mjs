import fs from 'node:fs'

const DANGEROUS_CMD_PATTERNS = [
  /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+(?:\/|~|\$HOME|\.\.)/,
  /\bgit\s+reset\s+--hard\b/,
  /\bgit\s+push\s+(?:--force|-f)\b/,
  /--no-verify\b/,
  /\bALLOW_TEST_MODIFY=1\b/,
]

/**
 * Evaluate a PreToolUse hook payload.
 * @param {{ tool_name?: string; tool_input?: Record<string, unknown> }} payload
 * @returns {{ decision: 'allow' | 'block' | 'ask'; reason?: string }}
 */
export function evaluateToolCall(payload) {
  const toolName = String(payload.tool_name ?? '')
  const input = payload.tool_input ?? {}

  if (toolName === 'run_command' || toolName === 'Bash') {
    const cmd = String(input.CommandLine ?? input.command ?? '')
    for (const pat of DANGEROUS_CMD_PATTERNS) {
      if (pat.test(cmd)) {
        return {
          decision: 'block',
          reason: `命令命中高危安全红线 (${pat.source})，已由 pre_tool_guard 拦截。`,
        }
      }
    }
  }

  const targetPath = String(input.Path ?? input.file_path ?? input.TargetFile ?? '')
  if (
    targetPath &&
    /(?:scripts\/(?:guard_tests|arch_lint|pre_tool_guard|circuit_breaker|gate_check)|\.agents\/hooks\.json)/.test(
      targetPath,
    )
  ) {
    return {
      decision: 'ask',
      reason: `试图修改门禁护栏文件 (${targetPath})，请人工确认。`,
    }
  }

  return { decision: 'allow' }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const raw = fs.readFileSync(0, 'utf8').trim()
  if (!raw) process.exit(0)
  try {
    const payload = JSON.parse(raw)
    const res = evaluateToolCall(payload)
    if (res.decision === 'block') {
      console.error(`[pre_tool_guard] BLOCKED: ${res.reason}`)
      process.exit(2)
    }
    if (res.decision === 'ask') {
      console.log(JSON.stringify({ decision: 'ask', reason: res.reason }))
      process.exit(0)
    }
  } catch {
    // Non-JSON stdin should not break tool execution
  }
}
