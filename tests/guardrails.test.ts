import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { runArchLint } from '../scripts/arch_lint.mjs'

describe('照见架构红线 0-Token 守卫自测', () => {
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
})
