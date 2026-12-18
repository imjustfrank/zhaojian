import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { runArchLint } from '../scripts/arch_lint.mjs'
import { recordFailure, resetCard } from '../scripts/circuit_breaker.mjs'
import { inspectTestDiff } from '../scripts/guard_tests.mjs'
import { evaluateToolCall } from '../scripts/pre_tool_guard.mjs'

describe('AI 工程化 0-Token 门禁与护栏自测', () => {
  it('arch_lint 拦截跨插件直接 import、越权导入 better-sqlite3 与插件直接调用 fetch', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zj-arch-'))
    try {
      const pluginA = path.join(tmp, 'plugins', 'a', 'index.ts')
      fs.mkdirSync(path.dirname(pluginA), { recursive: true })
      fs.writeFileSync(
        pluginA,
        `import { x } from '../b/index.js'\nimport Database from 'better-sqlite3'\nexport const run = () => fetch('https://example.com')\nexport { x, Database }\n`,
      )

      const violations = runArchLint(tmp)
      const rules = violations.map((v) => v.rule)
      expect(rules).toContain('ARCH-01')
      expect(rules).toContain('ARCH-02')
      expect(rules).toContain('ARCH-04')
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('guard_tests 拦截删除既有 expect 断言或新增 .skip 标记', () => {
    const diff = [
      '@@ -1,4 +1,4 @@',
      '-  it("works", () => {',
      '+  it.skip("works", () => {',
      '-    expect(1).toBe(1)',
      '   })',
    ].join('\n')

    const issues = inspectTestDiff('tests/sample.test.ts', diff)
    expect(issues.length).toBeGreaterThanOrEqual(2)
    expect(issues.some((m) => m.includes('skip'))).toBe(true)
    expect(issues.some((m) => m.includes('expect()'))).toBe(true)
  })

  it('circuit_breaker 连续 3 次同指纹失败自动熔断并写入看板 Blocked 列', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zj-cb-'))
    try {
      const stateFile = path.join(tmp, 'state.json')
      const boardFile = path.join(tmp, 'BOARD.md')
      fs.writeFileSync(boardFile, '# Board\n\n## Blocked\n- *(暂无卡点)*\n\n## Done\n')

      const r1 = recordFailure({
        cardId: 'CARD-99',
        step: '[3/6] tsc',
        logText: 'error TS2322: Type string is not assignable',
        stateFile,
        boardFile,
      })
      const r2 = recordFailure({
        cardId: 'CARD-99',
        step: '[3/6] tsc',
        logText: 'error TS2322: Type string is not assignable',
        stateFile,
        boardFile,
      })
      const r3 = recordFailure({
        cardId: 'CARD-99',
        step: '[3/6] tsc',
        logText: 'error TS2322: Type string is not assignable',
        stateFile,
        boardFile,
      })

      expect(r1.tripped).toBe(false)
      expect(r2.tripped).toBe(false)
      expect(r3.tripped).toBe(true)
      expect(fs.readFileSync(boardFile, 'utf8')).toContain('CARD-99')

      resetCard('CARD-99', stateFile)
      expect(JSON.parse(fs.readFileSync(stateFile, 'utf8'))).not.toHaveProperty('CARD-99')
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('pre_tool_guard 拦截高危强推与绕过门禁命令，并保护护栏脚本自身', () => {
    expect(
      evaluateToolCall({
        tool_name: 'run_command',
        tool_input: { CommandLine: 'git push --force origin main' },
      }).decision,
    ).toBe('block')

    expect(
      evaluateToolCall({
        tool_name: 'run_command',
        tool_input: { CommandLine: 'git commit --no-verify -m "x"' },
      }).decision,
    ).toBe('block')

    expect(
      evaluateToolCall({
        tool_name: 'edit_file',
        tool_input: { Path: '/repo/scripts/guard_tests.mjs' },
      }).decision,
    ).toBe('ask')

    expect(
      evaluateToolCall({
        tool_name: 'run_command',
        tool_input: { CommandLine: 'npm test' },
      }).decision,
    ).toBe('allow')
  })
})
