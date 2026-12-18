import type { RpcResult, StreamChunk } from '@zhaojian/shared/types'

export class ClientConnection {
  private readonly apiBaseUrl: string
  private readonly token: string

  constructor(apiBaseUrl: string, token: string) {
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, '')
    this.token = token
  }

  async call<T = unknown>(method: string, params: unknown = {}): Promise<T> {
    const res = await fetch(`${this.apiBaseUrl}/api/rpc/${encodeURIComponent(method)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Zhaojian-Token': this.token,
      },
      body: JSON.stringify(params),
    })
    const json = (await res.json()) as RpcResult<T>
    if (!res.ok || !json.ok) {
      throw new Error(json.error ?? `RPC 调用失败 (${res.status})`)
    }
    return json.data as T
  }

  async *stream(method: string, params: unknown = {}): AsyncGenerator<StreamChunk, void, void> {
    const res = await fetch(`${this.apiBaseUrl}/api/stream/${encodeURIComponent(method)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Zhaojian-Token': this.token,
      },
      body: JSON.stringify(params),
    })
    if (!res.ok || !res.body) {
      throw new Error(`Stream RPC 请求失败 (${res.status})`)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (!payload) continue
        yield JSON.parse(payload) as StreamChunk
      }
    }
  }
}
