import type { AiConfig, PrivacyLevel } from '@zhaojian/shared/types'
import { type Context, Service } from 'cordis'

export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface AiCallOptions {
  callerPluginId: string
  privacyLevel: PrivacyLevel
  temperature?: number | undefined
  signal?: AbortSignal | undefined
}

export function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    const host = parsed.hostname.toLowerCase()
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]'
  } catch {
    return false
  }
}

/**
 * Unified OpenAI-compatible AI gateway (covers Ollama / LM Studio / OpenAI / DeepSeek / Gemini).
 * Enforces architectural LOCAL_ONLY privacy isolation before any outbound request.
 */
export class AiService extends Service {
  private config: AiConfig

  constructor(ctx: Context, initialConfig: AiConfig) {
    super(ctx, 'ai')
    this.config = { ...initialConfig }
  }

  getConfig(): AiConfig {
    return { ...this.config }
  }

  updateConfig(next: AiConfig): void {
    this.config = { ...next }
  }

  isConfigured(): boolean {
    return Boolean(this.config.baseUrl.trim() && this.config.model.trim())
  }

  assertPrivacyBoundary(opts: AiCallOptions, targetBaseUrl = this.config.baseUrl): void {
    if (opts.privacyLevel === 'LOCAL_ONLY' && !isLoopbackUrl(targetBaseUrl)) {
      throw new Error(
        `[LOCAL_ONLY 隐私硬拦截] 插件 "${opts.callerPluginId}" 声明仅限本机离线模型，禁止访问非回环地址 "${targetBaseUrl}"。`,
      )
    }
    const veto = this.ctx.bail('privacy:before_external_ai', {
      pluginId: opts.callerPluginId,
      privacyLevel: opts.privacyLevel,
      baseUrl: targetBaseUrl,
    })
    if (typeof veto === 'string' && veto.length > 0) {
      throw new Error(veto)
    }
  }

  async chat(messages: ChatCompletionMessage[], opts: AiCallOptions): Promise<string> {
    this.assertPrivacyBoundary(opts)
    const endpoint = `${this.config.baseUrl.replace(/\/+$/, '')}/chat/completions`
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.config.apiKey ? { Authorization: `Bearer ${this.config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: this.config.model,
        messages,
        temperature: opts.temperature ?? 0.7,
        stream: false,
      }),
      ...(opts.signal ? { signal: opts.signal } : {}),
    })

    if (!res.ok) {
      const body = await res.text()
      throw new Error(`模型请求失败 (${res.status}): ${body.slice(0, 200)}`)
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    return json.choices?.[0]?.message?.content ?? ''
  }

  async *streamChat(
    messages: ChatCompletionMessage[],
    opts: AiCallOptions,
  ): AsyncGenerator<string, void, void> {
    this.assertPrivacyBoundary(opts)
    const endpoint = `${this.config.baseUrl.replace(/\/+$/, '')}/chat/completions`
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.config.apiKey ? { Authorization: `Bearer ${this.config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: this.config.model,
        messages,
        temperature: opts.temperature ?? 0.7,
        stream: true,
      }),
      ...(opts.signal ? { signal: opts.signal } : {}),
    })

    if (!res.ok || !res.body) {
      const body = await res.text()
      throw new Error(`流式模型请求失败 (${res.status}): ${body.slice(0, 200)}`)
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
        if (!payload || payload === '[DONE]') continue
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>
          }
          const delta = parsed.choices?.[0]?.delta?.content
          if (delta) yield delta
        } catch {
          // Ignore partial SSE comment/heartbeat chunks
        }
      }
    }
  }

  async testConnection(
    candidate: AiConfig,
  ): Promise<{ ok: boolean; latencyMs: number; message: string }> {
    const start = Date.now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      const endpoint = `${candidate.baseUrl.replace(/\/+$/, '')}/models`
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: candidate.apiKey ? { Authorization: `Bearer ${candidate.apiKey}` } : {},
        signal: controller.signal,
      })
      const latencyMs = Date.now() - start
      if (res.ok) {
        return { ok: true, latencyMs, message: `连接成功（${latencyMs}ms）` }
      }
      return { ok: false, latencyMs, message: `端点返回 HTTP ${res.status}` }
    } catch (err) {
      const latencyMs = Date.now() - start
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, latencyMs, message: `连接失败：${msg}` }
    } finally {
      clearTimeout(timer)
    }
  }
}
