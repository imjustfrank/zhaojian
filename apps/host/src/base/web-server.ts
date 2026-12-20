import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import type { BootPayload, RpcResult } from '@zhaojian/shared/types'
import type { Context } from 'cordis'
import {
  getPlatformShimByPathname,
  injectImportMapIfMissing,
  resolveAndCompilePluginClientAsset,
} from './platform-bridge.ts'

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

function isAllowedHostHeader(hostHeader: string | undefined): boolean {
  if (!hostHeader) return false
  const host = hostHeader.split(':')[0]?.toLowerCase() ?? ''
  return host === '127.0.0.1' || host === 'localhost'
}

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true
  try {
    const parsed = new URL(origin)
    const host = parsed.hostname.toLowerCase()
    return host === '127.0.0.1' || host === 'localhost'
  } catch {
    return false
  }
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  return raw ? JSON.parse(raw) : {}
}

function injectBootPayload(html: string, payload: BootPayload): string {
  const withImportMap = injectImportMapIfMissing(html)
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c')
  const bootTag = `<script>window.__ZJ_BOOT__ = ${safeJson};</script>`
  if (withImportMap.includes('</head>')) {
    return withImportMap.replace('</head>', `  ${bootTag}\n</head>`)
  }
  return `${bootTag}\n${withImportMap}`
}

export interface WebServerOptions {
  port: number
  token: string
  clientDistDir?: string | undefined
  getBootPayload: (apiBaseUrl: string) => BootPayload
}

export interface RunningWebServer {
  port: number
  url: string
  close: () => Promise<void>
}

/**
 * Local-only HTTP server strictly bound to 127.0.0.1.
 * Dispatches /api/rpc/:method and /api/stream/:method directly to ctx.connection,
 * and injects window.__ZJ_BOOT__ into index.html (index-tap).
 */
export async function startWebServer(
  ctx: Context,
  options: WebServerOptions,
): Promise<RunningWebServer> {
  let boundPort = options.port

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url ?? '/', `http://127.0.0.1:${boundPort}`)
    const pathname = urlObj.pathname

    // CORS headers for Vite dev server on localhost / 127.0.0.1
    const origin = req.headers.origin
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Zhaojian-Token')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    if (!isAllowedHostHeader(req.headers.host) || !isAllowedOrigin(origin)) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: false, error: '拒绝非本机回环来源访问' }))
      return
    }

    if (pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: true, status: 'healthy' }))
      return
    }

    if (pathname === '/api/boot' && req.method === 'GET') {
      const apiBaseUrl = `http://127.0.0.1:${boundPort}`
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(options.getBootPayload(apiBaseUrl)))
      return
    }

    if (pathname.startsWith('/api/rpc/') && req.method === 'POST') {
      if (req.headers['x-zhaojian-token'] !== options.token) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: '无效的本机会话令牌' }))
        return
      }
      const method = decodeURIComponent(pathname.slice('/api/rpc/'.length))
      try {
        const params = await readJsonBody(req)
        const data = await ctx.connection.invokeUnary(method, params)
        const result: RpcResult = { ok: true, data }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify(result))
      } catch (err) {
        const result: RpcResult = {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        }
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify(result))
      }
      return
    }

    if (pathname.startsWith('/api/stream/') && req.method === 'POST') {
      if (req.headers['x-zhaojian-token'] !== options.token) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: '无效的本机会话令牌' }))
        return
      }
      const method = decodeURIComponent(pathname.slice('/api/stream/'.length))
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      })
      try {
        const params = await readJsonBody(req)
        for await (const chunk of ctx.connection.invokeStream(method, params)) {
          res.write(`data: ${JSON.stringify(chunk)}\n\n`)
        }
      } catch (err) {
        res.write(
          `data: ${JSON.stringify({ type: 'error', error: err instanceof Error ? err.message : String(err) })}\n\n`,
        )
      }
      res.end()
      return
    }

    if (pathname.startsWith('/static/platform/') && req.method === 'GET') {
      const shim = await getPlatformShimByPathname(pathname)
      if (!shim) {
        res.writeHead(404)
        res.end('Platform Module Not Found')
        return
      }
      res.writeHead(200, { 'Content-Type': MIME_TYPES['.js'] })
      res.end(shim)
      return
    }

    if (pathname.startsWith('/static/plugins/')) {
      const rest = pathname.slice('/static/plugins/'.length)
      const slashIdx = rest.indexOf('/')
      if (slashIdx <= 0) {
        res.writeHead(404)
        res.end('Not Found')
        return
      }
      const pluginId = decodeURIComponent(rest.slice(0, slashIdx))
      const relAsset = decodeURIComponent(rest.slice(slashIdx + 1))
      const pluginDir = ctx.pluginManager.getPluginDir(pluginId)
      if (!pluginDir) {
        res.writeHead(404)
        res.end('Plugin Not Found')
        return
      }
      try {
        const asset = await resolveAndCompilePluginClientAsset(pluginDir, relAsset)
        if (!asset) {
          res.writeHead(404)
          res.end('Asset Not Found')
          return
        }
        if (asset.kind === 'code') {
          res.writeHead(200, { 'Content-Type': MIME_TYPES['.js'] })
          res.end(asset.code)
          return
        }
        const ext = path.extname(asset.filePath)
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' })
        fs.createReadStream(asset.filePath).pipe(res)
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end(err instanceof Error ? err.message : String(err))
      }
      return
    }

    // Serve built client SPA with window.__ZJ_BOOT__ injection
    if (options.clientDistDir && fs.existsSync(options.clientDistDir)) {
      const targetRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
      let filePath = path.resolve(options.clientDistDir, targetRel)
      if (!filePath.startsWith(path.resolve(options.clientDistDir)) || !fs.existsSync(filePath)) {
        filePath = path.join(options.clientDistDir, 'index.html')
      }
      if (fs.existsSync(filePath)) {
        const ext = path.extname(filePath)
        if (ext === '.html') {
          const html = fs.readFileSync(filePath, 'utf8')
          const apiBaseUrl = `http://127.0.0.1:${boundPort}`
          res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'] })
          res.end(injectBootPayload(html, options.getBootPayload(apiBaseUrl)))
          return
        }
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' })
        fs.createReadStream(filePath).pipe(res)
        return
      }
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(
      '<!doctype html><html><body><h2>照见本地宿主已启动</h2><p>请运行 <code>npm run build</code> 构建前端，或启动 <code>apps/client</code> 开发服务。</p></body></html>',
    )
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port, '127.0.0.1', () => resolve())
  })

  boundPort = (server.address() as AddressInfo).port
  const close = () =>
    new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })

  ctx.effect(() => () => {
    void close()
  })

  return {
    port: boundPort,
    url: `http://127.0.0.1:${boundPort}`,
    close,
  }
}
