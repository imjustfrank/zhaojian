import type { ClientPluginHost } from '@zhaojian/client/plugin'
import type { DailyPage, MoodEntry } from '@zhaojian/shared/types'
import { Badge, Button, Card, Input, Notice } from '@zhaojian/ui-primitives'
import { useCallback, useEffect, useState } from 'react'

export const id = 'core.daily-page'

interface DailyPageResponse {
  date: string
  page: DailyPage | null
  docRelPath: string
  moodCount: number
  chatCount: number
}

const MOOD_LABELS: Record<MoodEntry['level'], string> = {
  1: '😞 郁闷',
  2: '😕 有点低落',
  3: '😐 一般',
  4: '🙂 不错',
  5: '😄 开心',
}

function todayDateStr(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function apply(host: ClientPluginHost): void {
  function DailyPageHomeWidget() {
    const [data, setData] = useState<DailyPageResponse | null>(null)

    useEffect(() => {
      void host.connection
        .call<DailyPageResponse>('dailyPage.get', { date: todayDateStr() })
        .then(setData)
        .catch(() => {})
    }, [])

    return (
      <Card
        title="今日一页"
        subtitle={
          data?.page
            ? `已生成 · ${data.date}`
            : `今日素材：${data?.moodCount ?? 0} 次心情 · ${data?.chatCount ?? 0} 段随心聊`
        }
        action={
          <Button size="sm" onClick={() => host.store.navigate('/daily')}>
            {data?.page ? '查看' : '去生成'}
          </Button>
        }
      >
        <p style={{ margin: 0, fontSize: '14px', color: 'var(--zj-muted)', lineHeight: 1.6 }}>
          {data?.page?.mirrorReply ??
            '按需为你轻轻汇总今天的片刻与觉察，哪怕整天留白也能温柔成页。'}
        </p>
      </Card>
    )
  }

  function DailyPageView() {
    const [date, setDate] = useState(todayDateStr)
    const [dates, setDates] = useState<string[]>([])
    const [data, setData] = useState<DailyPageResponse | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const loadDate = useCallback(async (targetDate: string) => {
      setError(null)
      try {
        const [res, historyDates] = await Promise.all([
          host.connection.call<DailyPageResponse>('dailyPage.get', { date: targetDate }),
          host.connection.call<string[]>('dailyPage.listDates', {}),
        ])
        setData(res)
        setDates(historyDates)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }, [])

    useEffect(() => {
      void loadDate(date)
    }, [date, loadDate])

    const onGenerate = async (force: boolean) => {
      if (busy) return
      setBusy(true)
      setError(null)
      try {
        const res = await host.connection.call<DailyPageResponse>('dailyPage.generate', {
          date,
          force,
        })
        setData(res)
        const historyDates = await host.connection.call<string[]>('dailyPage.listDates', {})
        setDates(historyDates)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setBusy(false)
      }
    }

    const page = data?.page ?? null

    return (
      <div style={{ display: 'grid', gap: '16px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '20px' }}>今日一页 · {date}</h2>
            <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--zj-muted)' }}>
              按需生成并归档至 <code>{data?.docRelPath ?? `plugins/${id}/${date}.md`}</code>
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value || todayDateStr())}
              style={{ width: '160px' }}
            />
            <Button disabled={busy} onClick={() => void onGenerate(Boolean(page))}>
              {busy ? '生成中...' : page ? '重新生成' : '生成今日一页'}
            </Button>
          </div>
        </div>

        {dates.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: 'var(--zj-muted)' }}>按日回看：</span>
            {dates.slice(0, 10).map((d) => (
              <Button
                key={d}
                size="sm"
                variant={d === date ? 'primary' : 'secondary'}
                onClick={() => setDate(d)}
              >
                {d}
              </Button>
            ))}
          </div>
        )}

        {error && <Notice tone="danger">{error}</Notice>}

        {!page ? (
          <Card
            title="这一天尚未生成《今日一页》"
            subtitle={`当日素材：${data?.moodCount ?? 0} 次心情 · ${data?.chatCount ?? 0} 段随心聊`}
          >
            <p style={{ margin: 0, fontSize: '14px', color: 'var(--zj-muted)', lineHeight: 1.7 }}>
              点击右上角「生成今日一页」，即便这一天安静留白或只点过一次心情，也会温柔为你留下一页归档。
            </p>
          </Card>
        ) : (
          <div style={{ display: 'grid', gap: '14px' }}>
            {page.moodFlow.length > 0 && (
              <Card title="今日心情流动">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {page.moodFlow.map((m) => (
                    <Badge key={m.id}>
                      {formatTime(m.recordedAt)} {MOOD_LABELS[m.level]}
                      {m.note ? ` · ${m.note}` : ''}
                    </Badge>
                  ))}
                </div>
              </Card>
            )}

            {page.highlights.length > 0 && (
              <Card title="今日发生了什么">
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '14px', lineHeight: 1.7 }}>
                  {page.highlights.map((item, idx) => (
                    <li key={`${date}-hl-${idx}`}>{item}</li>
                  ))}
                </ul>
              </Card>
            )}

            <Card title="今日觉察">
              <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.75 }}>{page.reflection}</p>
            </Card>

            {page.wisdomMapping && (
              <Card title="智慧映照" subtitle="来自「佛学智慧映照」插件">
                <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.75 }}>
                  {page.wisdomMapping}
                </p>
              </Card>
            )}

            <Card title="一句话回应">
              <p
                style={{
                  margin: 0,
                  fontSize: '15px',
                  fontWeight: 500,
                  color: 'var(--zj-accent)',
                  lineHeight: 1.7,
                }}
              >
                “{page.mirrorReply}”
              </p>
            </Card>
          </div>
        )}
      </div>
    )
  }

  host.ctx.effect(() =>
    host.slots.registerList('sidebar.nav', id, {
      id: 'nav.daily-page',
      label: '今日一页',
      route: '/daily',
      order: 30,
    }),
  )
  host.ctx.effect(() =>
    host.slots.registerKeyed('page.routes', id, '/daily', {
      route: '/daily',
      title: '今日一页',
      component: DailyPageView,
    }),
  )
  host.ctx.effect(() =>
    host.slots.registerList('home.widgets', id, {
      id: 'widget.daily-page',
      title: '今日一页',
      order: 20,
      component: DailyPageHomeWidget,
    }),
  )
}
