import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const REPO_ROOT = path.resolve(import.meta.dirname, '../../../..')
const VALID_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/
const localRequire = createRequire(import.meta.url)

/**
 * Canonical browser importmap table bridging bare specifiers to host window.__ZJ_PLATFORM__ singletons.
 */
export const PLATFORM_IMPORT_MAP: Readonly<Record<string, string>> = {
  react: '/static/platform/react.js',
  'react-dom': '/static/platform/react-dom.js',
  'react-dom/client': '/static/platform/react-dom-client.js',
  'react/jsx-runtime': '/static/platform/react-jsx-runtime.js',
  'react/jsx-dev-runtime': '/static/platform/react-jsx-dev-runtime.js',
  cordis: '/static/platform/cordis.js',
  '@zhaojian/ui-slots': '/static/platform/ui-slots.js',
  '@zhaojian/ui-primitives': '/static/platform/ui-primitives.js',
}

const PATHNAME_TO_SPECIFIER = new Map<string, string>(
  Object.entries(PLATFORM_IMPORT_MAP).map(([spec, urlPath]) => [urlPath, spec]),
)

const shimCache = new Map<string, string>()

interface CachedClientBundle {
  code: string
  inputMtimes: Map<string, number>
}

const clientBundleCache = new Map<string, CachedClientBundle>()

async function discoverModuleNamedExports(specifier: string): Promise<string[]> {
  try {
    const loaded = localRequire(specifier) as Record<string, unknown> | null
    if (loaded && (typeof loaded === 'object' || typeof loaded === 'function')) {
      const keys = Object.keys(loaded).filter((k) => VALID_IDENTIFIER.test(k) && k !== 'default')
      if (keys.length > 0) {
        return keys.sort()
      }
    }
  } catch {
    // Workspace .ts/.tsx packages fall through to esbuild export analysis below.
  }

  const res = await build({
    stdin: {
      contents: `export * from ${JSON.stringify(specifier)}`,
      resolveDir: REPO_ROOT,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    write: false,
    metafile: true,
    logLevel: 'silent',
  })

  const firstOutput = Object.values(res.metafile.outputs)[0]
  return (firstOutput?.exports ?? [])
    .filter((k) => VALID_IDENTIFIER.test(k) && k !== 'default')
    .sort()
}

function buildPlatformShimSource(specifier: string, namedExports: string[]): string {
  const specLit = JSON.stringify(specifier)
  const lines = [
    `const __zj_raw = globalThis.__ZJ_PLATFORM__?.[${specLit}];`,
    'if (!__zj_raw) {',
    `  throw new Error("[照见] PLATFORM_MODULES 尚未初始化: " + ${specLit});`,
    '}',
    'const __zj_def = (typeof __zj_raw === "object" || typeof __zj_raw === "function") && "default" in __zj_raw && __zj_raw.default ? __zj_raw.default : __zj_raw;',
    'export default __zj_def;',
  ]

  namedExports.forEach((name, idx) => {
    const keyLit = JSON.stringify(name)
    lines.push(
      `const __e${idx} = __zj_raw[${keyLit}] !== undefined ? __zj_raw[${keyLit}] : __zj_def[${keyLit}];`,
      `export { __e${idx} as ${name} };`,
    )
  })

  return `${lines.join('\n')}\n`
}

export async function getPlatformShimByPathname(pathname: string): Promise<string | null> {
  const specifier = PATHNAME_TO_SPECIFIER.get(pathname)
  if (!specifier) return null

  const cached = shimCache.get(specifier)
  if (cached !== undefined) return cached

  const namedExports = await discoverModuleNamedExports(specifier)
  const code = buildPlatformShimSource(specifier, namedExports)
  shimCache.set(specifier, code)
  return code
}

export function injectImportMapIfMissing(html: string): string {
  if (/<script\s[^>]*type=["']importmap["']/i.test(html)) {
    return html
  }
  const mapJson = JSON.stringify({ imports: PLATFORM_IMPORT_MAP }).replace(/</g, '\\u003c')
  const tag = `<script type="importmap">${mapJson}</script>`
  if (html.includes('<head>')) {
    return html.replace('<head>', `<head>\n  ${tag}`)
  }
  return `${tag}\n${html}`
}

function isSafeFileInside(rootDir: string, targetPath: string): boolean {
  const safeRoot = path.resolve(rootDir)
  const resolved = path.resolve(targetPath)
  return resolved.startsWith(`${safeRoot}${path.sep}`)
}

function isExistingFile(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile()
  } catch {
    return false
  }
}

export function resolvePluginServerEntry(pluginDir: string, declaredRel: string): string | null {
  const direct = path.resolve(pluginDir, declaredRel)
  if (!isSafeFileInside(pluginDir, direct)) return null
  if (isExistingFile(direct)) return direct

  const stripped = direct.replace(/\.(?:ts|js|mjs)$/, '')
  if (stripped !== direct) {
    for (const ext of ['.ts', '.js', '.mjs']) {
      const candidate = `${stripped}${ext}`
      if (isSafeFileInside(pluginDir, candidate) && isExistingFile(candidate)) {
        return candidate
      }
    }
  }
  return null
}

export function normalizePluginClientUrlPath(declaredRel: string): string {
  return declaredRel.replace(/^\.\//, '').replace(/\.(?:tsx|ts)$/, '.js')
}

export async function bundlePluginClientEntry(
  pluginDir: string,
  entryPath: string,
): Promise<string> {
  const absPluginDir = path.resolve(pluginDir)
  const absEntry = path.resolve(entryPath)

  const cached = clientBundleCache.get(absEntry)
  if (cached) {
    let valid = true
    for (const [inputFile, expectedMtime] of cached.inputMtimes) {
      try {
        if (fs.statSync(inputFile).mtimeMs !== expectedMtime) {
          valid = false
          break
        }
      } catch {
        valid = false
        break
      }
    }
    if (valid) return cached.code
  }

  const result = await build({
    absWorkingDir: absPluginDir,
    entryPoints: [absEntry],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    charset: 'utf8',
    write: false,
    metafile: true,
    logLevel: 'silent',
    external: Object.keys(PLATFORM_IMPORT_MAP),
  })

  const code = result.outputFiles[0]?.text ?? ''
  const inputMtimes = new Map<string, number>()
  for (const relInput of Object.keys(result.metafile.inputs)) {
    const absInput = path.resolve(absPluginDir, relInput)
    try {
      inputMtimes.set(absInput, fs.statSync(absInput).mtimeMs)
    } catch {
      // Ignore virtual inputs
    }
  }

  clientBundleCache.set(absEntry, { code, inputMtimes })
  return code
}

export type ResolvedPluginClientAsset =
  { kind: 'file'; filePath: string } | { kind: 'code'; code: string }

export async function resolveAndCompilePluginClientAsset(
  pluginDir: string,
  relAsset: string,
): Promise<ResolvedPluginClientAsset | null> {
  const requested = path.resolve(pluginDir, relAsset)
  if (!isSafeFileInside(pluginDir, requested)) return null

  if (isExistingFile(requested)) {
    const ext = path.extname(requested)
    if (ext === '.tsx' || ext === '.ts') {
      const code = await bundlePluginClientEntry(pluginDir, requested)
      return { kind: 'code', code }
    }
    return { kind: 'file', filePath: requested }
  }

  if (requested.endsWith('.js')) {
    const base = requested.slice(0, -3)
    for (const ext of ['.tsx', '.ts']) {
      const candidate = `${base}${ext}`
      if (isSafeFileInside(pluginDir, candidate) && isExistingFile(candidate)) {
        const code = await bundlePluginClientEntry(pluginDir, candidate)
        return { kind: 'code', code }
      }
    }
  }

  return null
}

export async function verifyPluginsDirectoryBuild(pluginsDir: string): Promise<number> {
  if (!fs.existsSync(pluginsDir)) return 0
  let compiledCount = 0

  for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const pluginDir = path.join(pluginsDir, entry.name)
    const pkgPath = path.join(pluginDir, 'package.json')
    if (!isExistingFile(pkgPath)) continue

    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      zhaojian?: { id?: string; server?: string; client?: string }
    }
    const zj = pkg.zhaojian
    if (!zj) continue

    if (zj.server && !resolvePluginServerEntry(pluginDir, zj.server)) {
      throw new Error(`插件 "${zj.id ?? entry.name}" 的后端入口不存在: ${zj.server}`)
    }

    if (zj.client) {
      const normalized = normalizePluginClientUrlPath(zj.client)
      const asset = await resolveAndCompilePluginClientAsset(pluginDir, normalized)
      if (!asset) {
        throw new Error(`插件 "${zj.id ?? entry.name}" 的前端入口不存在: ${zj.client}`)
      }
      compiledCount += 1
    }
  }

  return compiledCount
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--verify')) {
    const targetDir = path.join(REPO_ROOT, 'plugins')
    verifyPluginsDirectoryBuild(targetDir)
      .then((count) => {
        console.log(`[platform-bridge] 已验证 ${count} 个内置前端插件 TSX/ESM 转译通过。`)
      })
      .catch((err) => {
        console.error('[platform-bridge] 插件构建校验失败:', err)
        process.exit(1)
      })
  }
}
