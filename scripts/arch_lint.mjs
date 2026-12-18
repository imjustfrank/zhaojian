import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const ROOT = path.resolve(import.meta.dirname, '..')
const SCAN_DIRS = ['packages', 'apps', 'plugins']
const SOURCE_EXTS = new Set(['.ts', '.tsx', '.mts', '.cts'])

/** @typedef {{ rule: string; file: string; line: number; message: string }} Violation */

/**
 * Recursively collect TypeScript source files under a directory.
 * @param {string} dir
 * @returns {string[]}
 */
function collectFiles(dir) {
  if (!fs.existsSync(dir)) return []
  /** @type {string[]} */
  const results = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === 'build' ||
      entry.name.startsWith('.')
    ) {
      continue
    }
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectFiles(full))
    } else if (SOURCE_EXTS.has(path.extname(entry.name))) {
      results.push(full)
    }
  }
  return results
}

/**
 * Extract plugin folder name if path is under plugins/<name>/...
 * @param {string} relPath
 * @returns {string | null}
 */
function getPluginName(relPath) {
  const parts = relPath.split(path.sep)
  if (parts[0] === 'plugins' && parts.length >= 2) {
    return parts[1] ?? null
  }
  return null
}

/**
 * Check a single TypeScript file using the TypeScript AST.
 * @param {string} absFile
 * @param {string} rootDir
 * @returns {Violation[]}
 */
export function checkFile(absFile, rootDir = ROOT) {
  const relPath = path.relative(rootDir, absFile)
  const isTest = /\.test\.tsx?$/.test(relPath)
  const content = fs.readFileSync(absFile, 'utf8')
  const sourceFile = ts.createSourceFile(
    absFile,
    content,
    ts.ScriptTarget.Latest,
    true,
    absFile.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )

  /** @type {Violation[]} */
  const violations = []
  const currentPlugin = getPluginName(relPath)

  /**
   * @param {ts.Node} node
   * @param {string} rule
   * @param {string} message
   */
  const report = (node, rule, message) => {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
    violations.push({ rule, file: relPath, line: line + 1, message })
  }

  /** @param {ts.Node} node */
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text
      const isTypeOnly = Boolean(node.importClause?.isTypeOnly)

      // ARCH-01: Forbid direct cross-plugin imports
      if (currentPlugin && spec.startsWith('.')) {
        const resolved = path.relative(rootDir, path.resolve(path.dirname(absFile), spec))
        const targetPlugin = getPluginName(resolved)
        if (targetPlugin && targetPlugin !== currentPlugin) {
          report(
            node,
            'ARCH-01',
            `插件 "${currentPlugin}" 严禁直接导入另一个插件 "${targetPlugin}"（${spec}），请通过 Cordis ctx 服务或事件解耦。`,
          )
        }
      }

      // ARCH-02: Only apps/host/src/base/storage.ts (and tests) may import better-sqlite3
      if (
        spec === 'better-sqlite3' &&
        !isTest &&
        relPath !== path.join('apps', 'host', 'src', 'base', 'storage.ts')
      ) {
        report(
          node,
          'ARCH-02',
          '严禁在 storage 底座服务之外直接导入 better-sqlite3，所有数据库读写必须经由 storage 服务以保障 Markdown 单向投影。',
        )
      }

      // ARCH-03: packages/shared/src/types.ts must stay 0 runtime dependencies
      if (
        relPath === path.join('packages', 'shared', 'src', 'types.ts') &&
        !isTypeOnly &&
        !spec.startsWith('.')
      ) {
        report(
          node,
          'ARCH-03',
          `packages/shared/src/types.ts 必须保持零第三方运行时依赖，禁止非 type 导入 "${spec}"。`,
        )
      }
    }

    // ARCH-04: Plugins must not call global fetch() directly
    if (
      currentPlugin &&
      !isTest &&
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'fetch'
    ) {
      report(
        node,
        'ARCH-04',
        `插件 "${currentPlugin}" 严禁直接调用全局 fetch()，网络与大模型请求必须经由 ctx.ai 或 ctx.connection 以守住 LOCAL_ONLY 隐私拦截。`,
      )
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return violations
}

/**
 * Scan all configured directories under rootDir.
 * @param {string} rootDir
 * @returns {Violation[]}
 */
export function runArchLint(rootDir = ROOT) {
  /** @type {Violation[]} */
  const all = []
  for (const dir of SCAN_DIRS) {
    for (const file of collectFiles(path.join(rootDir, dir))) {
      all.push(...checkFile(file, rootDir))
    }
  }
  return all
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const violations = runArchLint(ROOT)
  if (violations.length > 0) {
    console.error(`[arch_lint] 发现 ${violations.length} 处架构红线违规：`)
    for (const v of violations) {
      console.error(`  - [${v.rule}] ${v.file}:${v.line} — ${v.message}`)
    }
    process.exit(1)
  }
  console.log('[arch_lint] 0-Token AST 架构守卫通过。')
}
