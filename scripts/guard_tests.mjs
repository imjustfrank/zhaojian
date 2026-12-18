import { execFileSync } from 'node:child_process'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const FORBIDDEN_ADDED_PATTERNS = [
  { name: 'skip', regex: /\b(?:it|test|describe)\.skip\s*\(/ },
  { name: 'only', regex: /\b(?:it|test|describe)\.only\s*\(/ },
  { name: 'xit/xtest', regex: /\b(?:xit|xtest|xdescribe)\s*\(/ },
]

/**
 * Analyze a unified git diff for a tracked test file.
 * @param {string} file
 * @param {string} diffText
 * @returns {string[]}
 */
export function inspectTestDiff(file, diffText) {
  /** @type {string[]} */
  const issues = []
  let addedExpects = 0
  let removedExpects = 0
  let addedTests = 0
  let removedTests = 0

  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue
    if (line.startsWith('+')) {
      const body = line.slice(1)
      for (const pat of FORBIDDEN_ADDED_PATTERNS) {
        if (pat.regex.test(body)) {
          issues.push(`${file}: 严禁在测试中新增 ${pat.name} 跳过/独占标记 -> ${body.trim()}`)
        }
      }
      const expMatches = body.match(/\bexpect\s*\(/g)
      if (expMatches) addedExpects += expMatches.length
      if (/\b(?:it|test)\s*\(/.test(body)) addedTests += 1
    } else if (line.startsWith('-')) {
      const body = line.slice(1)
      const expMatches = body.match(/\bexpect\s*\(/g)
      if (expMatches) removedExpects += expMatches.length
      if (/\b(?:it|test)\s*\(/.test(body)) removedTests += 1
    }
  }

  if (removedTests > addedTests) {
    issues.push(
      `${file}: 既有测试用例数量减少（删除 ${removedTests} / 新增 ${addedTests}），未经人工授权严禁删减既有测试。`,
    )
  }
  if (removedExpects > addedExpects) {
    issues.push(
      `${file}: 既有测试断言 expect() 数量减少（删除 ${removedExpects} / 新增 ${addedExpects}），未经人工授权严禁弱化断言。`,
    )
  }

  return issues
}

/**
 * Run anti-tamper guard against git HEAD for tracked test files.
 * @param {string} cwd
 * @returns {string[]}
 */
export function runGuardTests(cwd = ROOT) {
  if (process.env.ALLOW_TEST_MODIFY === '1') {
    return []
  }

  let changedFilesRaw = ''
  try {
    changedFilesRaw = execFileSync('git', ['diff', 'HEAD', '--name-only'], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    })
  } catch {
    return []
  }

  const testFiles = changedFilesRaw
    .split('\n')
    .map((s) => s.trim())
    .filter((f) => f && /\.test\.tsx?$/.test(f))

  /** @type {string[]} */
  const issues = []
  for (const file of testFiles) {
    const diff = execFileSync('git', ['diff', 'HEAD', '--unified=0', '--', file], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    })
    issues.push(...inspectTestDiff(file, diff))
  }
  return issues
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const issues = runGuardTests(ROOT)
  if (issues.length > 0) {
    console.error('[guard_tests] 检测到未授权的既有测试篡改：')
    for (const issue of issues) {
      console.error(`  - ${issue}`)
    }
    process.exit(1)
  }
  console.log('[guard_tests] 防篡改测试门禁通过。')
}
