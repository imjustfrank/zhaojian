import type { ClientPluginHost } from '@zhaojian/client/plugin'
import type { ChatMessage } from '@zhaojian/shared/types'
import { Badge, Button, Card, Input, Notice } from '@zhaojian/ui-primitives'
import { useCallback, useEffect, useState } from 'react'

export const id = 'capture.mind-chat'

interface MindAskQuestionView {
  id: string
  category: string
  moodHint: string
  text: string
  quickReplies: string[]
}

interface MindAskStateView {
  date: string
  askedCount: number
  limit: number
  ended: boolean
  hasLowMood: boolean
  moodAvailable: boolean
  question: MindAskQuestionView | null
}

interface ChatListResult {
  date: string
  messages: ChatMessage[]
  askState: MindAskStateView | null
}

function todayDateStr(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function apply(host: ClientPluginHost): void {
  function MindChatHomeWidget() {
    const [count, setCount] = useState(0)
    const [promptPreview, setPromptPreview] = useState<string | null>(null)

    useEffect(() => {
      void host.connection
        .call<ChatListResult>('chat.list', { date: todayDateStr() })
        .then((res) => {
          setCount(res.messages.filter((m) => m.role === 'user').length)
          setPromptPreview(res.askState?.question?.text ?? null)
        })
        .catch(() => {})
    }, [])

    return (
      <Card
        title="随心记 · 轻聊"
        subtitle={count > 0 ? `今日已轻聊 ${count} 句` : '想说两句时随时来，不想说也没关系'}
        action={
          <Button size="sm" onClick={() => host.store.navigate('/chat')}>
            去聊聊
          </Button>
        }
      >
        <p style={{ margin: 0, fontSize: '14px', color: 'var(--zj-muted)', lineHeight: 1.6 }}>
          {promptPreview ?? '不需要长篇大论，写下一两个此刻浮现的念头就很好。'}
        </p>
      </Card>
    )
  }

  function MindChatPage() {
    const [date] = useState(todayDateStr)
    const [messages, setMessages] = useState<ChatMessage[]>([])
    const [askState, setAskState] = useState<MindAskStateView | null>(null)
    const [input, setInput] = useState('')
    const [streamingText, setStreamingText] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const refresh = useCallback(async () => {
      try {
        const res = await host.connection.call<ChatListResult>('chat.list', { date })
        setMessages(res.messages)
        setAskState(res.askState)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }, [date])

    useEffect(() => {
      void refresh()
    }, [refresh])

    const sendText = async (rawText: string) => {
      const content = rawText.trim()
      if (!content || busy) return
      setBusy(true)
      setError(null)
      setInput('')
      setStreamingText('')

      try {
        for await (const chunk of host.connection.stream('chat.send', {
          date,
          content,
          answeringQuestionId: askState?.question?.id,
        })) {
          if (chunk.type === 'token' && chunk.content) {
            setStreamingText((prev) => prev + chunk.content)
          } else if (chunk.type === 'error') {
            setError(chunk.error ?? '发送失败')
          } else if (chunk.type === 'event' && chunk.event === 'message_saved') {
            setStreamingText('')
            await refresh()
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setStreamingText('')
        setBusy(false)
      }
    }

    const onSkip = async () => {
      if (busy) return
      setBusy(true)
      setError(null)
      try {
        const res = await host.connection.call<{ askState: MindAskStateView | null }>('chat.skip', {
          date,
          questionId: askState?.question?.id,
        })
        setAskState(res.askState)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setBusy(false)
      }
    }

    const onEnd = async () => {
      if (busy) return
      setBusy(true)
      setError(null)
      try {
        const res = await host.connection.call<ChatListResult>('chat.end', { date })
        setMessages(res.messages)
        setAskState(res.askState)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setBusy(false)
      }
    }

    const onDelete = async (msgId: string) => {
      if (busy) return
      try {
        await host.connection.call('chat.delete', { id: msgId })
        await refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }

    const activeQuestion = askState && !askState.ended ? askState.question : null

    return (
      <div style={{ display: 'grid', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '20px' }}>随心记 · {date}</h2>
            <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--zj-muted)' }}>
              自由倾诉或轻点快捷回复，随时可跳过或结束，绝不催促追问。
            </p>
          </div>
          {askState && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <Badge tone={askState.ended ? 'neutral' : 'success'}>
                今日轻问 {askState.askedCount} / {askState.limit}
              </Badge>
              {!askState.ended && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void onEnd()}>
                  今天就聊到这
                </Button>
              )}
            </div>
          )}
        </div>

        {error && <Notice tone="danger">{error}</Notice>}

        <Card>
          <div style={{ display: 'grid', gap: '12px', minHeight: '220px' }}>
            {messages.length === 0 && !streamingText ? (
              <p style={{ margin: 0, fontSize: '14px', color: 'var(--zj-muted)', lineHeight: 1.7 }}>
                {activeQuestion
                  ? `此刻轻问：${activeQuestion.text}`
                  : '今天安静留白也很好。随时想写一句感受，直接输入发送即可。'}
              </p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
                    gap: '4px',
                  }}
                >
                  <div
                    style={{
                      maxWidth: '82%',
                      padding: '10px 14px',
                      borderRadius: '12px',
                      fontSize: '14px',
                      lineHeight: 1.65,
                      whiteSpace: 'pre-wrap',
                      background:
                        msg.role === 'user' ? 'var(--zj-accent-soft)' : 'var(--zj-surface-subtle)',
                      color: 'var(--zj-text)',
                    }}
                  >
                    {msg.content}
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDelete(msg.id)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--zj-muted)',
                      fontSize: '11px',
                      cursor: 'pointer',
                      padding: '0 4px',
                    }}
                  >
                    删除
                  </button>
                </div>
              ))
            )}

            {streamingText && (
              <div
                style={{
                  maxWidth: '82%',
                  padding: '10px 14px',
                  borderRadius: '12px',
                  fontSize: '14px',
                  lineHeight: 1.65,
                  whiteSpace: 'pre-wrap',
                  background: 'var(--zj-surface-subtle)',
                  color: 'var(--zj-text)',
                }}
              >
                {streamingText}
                <span style={{ opacity: 0.6 }}>▍</span>
              </div>
            )}
          </div>
        </Card>

        {activeQuestion && (
          <Card
            title="快捷回应"
            subtitle={activeQuestion.text}
            action={
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void onSkip()}>
                跳过这题
              </Button>
            }
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {activeQuestion.quickReplies.map((reply) => (
                <Button
                  key={reply}
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void sendText(reply)}
                >
                  {reply}
                </Button>
              ))}
            </div>
          </Card>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void sendText(input)
          }}
          style={{ display: 'flex', gap: '10px' }}
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="随便写点此刻的想法..."
            disabled={busy}
          />
          <Button type="submit" disabled={busy || !input.trim()} style={{ minWidth: '84px' }}>
            {busy ? '倾听中...' : '发送'}
          </Button>
        </form>
      </div>
    )
  }

  host.ctx.effect(() =>
    host.slots.registerList('sidebar.nav', id, {
      id: 'nav.mind-chat',
      label: '随心记',
      route: '/chat',
      order: 25,
    }),
  )
  host.ctx.effect(() =>
    host.slots.registerKeyed('page.routes', id, '/chat', {
      route: '/chat',
      title: '随心记',
      component: MindChatPage,
    }),
  )
  host.ctx.effect(() =>
    host.slots.registerList('home.widgets', id, {
      id: 'widget.mind-chat',
      title: '随心记',
      order: 15,
      component: MindChatHomeWidget,
    }),
  )
}
