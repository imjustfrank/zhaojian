import { execFile } from 'node:child_process'
import path from 'node:path'
import { createHostApp } from './index.ts'

const ROOT = path.resolve(import.meta.dirname, '../../..')

async function main() {
  const noOpen = process.argv.includes('--no-open')
  const portArgIdx = process.argv.indexOf('--port')
  const port =
    portArgIdx >= 0 ? Number(process.argv[portArgIdx + 1]) : Number(process.env.PORT ?? 3721)

  const app = await createHostApp({
    port: Number.isFinite(port) ? port : 3721,
    builtinPluginsDir: path.join(ROOT, 'plugins'),
    clientDistDir: path.join(ROOT, 'apps', 'client', 'dist'),
  })

  const url = app.server?.url ?? 'http://127.0.0.1:3721'
  console.log(`[照见] 本地服务已启动: ${url}`)
  console.log(`[照见] 配置目录: ${app.configDir}`)
  console.log(`[照见] 数据目录: ${app.dataDir}`)
  console.log(`[照见] 用户文档目录: ${app.getDocsDir()}`)
  console.log(`[照见] 插件文档目录: ${app.pluginDocsDir}`)

  if (!noOpen && process.platform === 'darwin') {
    execFile('open', [url])
  }

  const shutdown = async () => {
    console.log('\n[照见] 正在优雅关闭本地服务...')
    await app.dispose()
    process.exit(0)
  }

  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((err) => {
  console.error('[照见] 启动失败:', err)
  process.exit(1)
})
