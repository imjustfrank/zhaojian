import type { ClientPluginHost } from '@zhaojian/client/plugin'
import type { MoodEntry } from '@zhaojian/shared/types'
import { Badge, Button, Card, Input, Notice } from '@zhaojian/ui-primitives'
import { useCallback, useEffect, useState } from 'react'

export const id = 'capture.mood-picker'

interface MoodLevelOption {
  level: MoodEntry['level']
  emoji: string
  label: string
}

const MOOD_LEVELS: readonly MoodLevelOption[] = [
  { level: 1, emoji: '😞', label: '郁闷' },
  { level: 2, emoji: '😕', label: '有点低落' },
  { level: 3, emoji: '😐', label: '一般' },
  { level: 4, emoji: '🙂', label: '不错' },
  { level: 5, emoji: '😄', label: '开心' },
]

const PRESET_TAGS: readonly string[] = [
  '工作',
  '休息',
  '人际',
  '运动',
  '家人',
  '独处',
  '天气',
  '学习',
]

const WEEKDAY_LABELS: readonly string[] = ['日', '一', '二', '三', '四', '五', '六']

interface MoodListResponse {
  yearMonth: string
  entries: MoodEntry[]
}

function getMoodOption(level: MoodEntry['level']): MoodLevelOption {
  const found = MOOD_LEVELS.find((item) => item.level === level)
  return found ?? { level: 3, emoji: '😐', label: '一般' }
}

function formatDateKey(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatYearMonth(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yStr, mStr] = yearMonth.split('-')
  const d = new Date(Number(yStr), Number(mStr) - 1 + deltaMonths, 1)
  return formatYearMonth(d)
}

interface CalendarCell {
  key: string
  day: number | null
  dateKey: string | null
}

function buildMonthGrid(yearMonth: string): CalendarCell[] {
  const [yStr, mStr] = yearMonth.split('-')
  const year = Number(yStr)
  const monthIndex = Number(mStr) - 1
  const firstWeekday = new Date(year, monthIndex, 1).getDay()
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()

  const cells: CalendarCell[] = []
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ key: `pad-start-${i}`, day: null, dateKey: null })
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = `${yearMonth}-${String(day).padStart(2, '0')}`
    cells.push({ key: dateKey, day, dateKey })
  }
  const trailing = (7 - (cells.length % 7)) % 7
  for (let i = 0; i < trailing; i += 1) {
    cells.push({ key: `pad-end-${i}`, day: null, dateKey: null })
  }
  return cells
}

/**
 * 心情点选前端插件：
 * - home.widgets：温润「一键记心情」卡片（5 档表情一键点选 + 可选标签/备注 + 删除）
 * - sidebar.nav + page.routes ('/mood')：纯 CSS Grid 留白心情日历（未记录日安静留白，无催促提示）
 * - 全部插槽注册包裹于 host.ctx.effect，热卸载零残留
 */
export function apply(host: ClientPluginHost): void {
  function MoodPickerWidget() {
    const todayKey = formatDateKey(Date.now())
    const currentMonth = todayKey.slice(0, 7)

    const [selectedLevel, setSelectedLevel] = useState<MoodEntry['level'] | null>(null)
    const [selectedTags, setSelectedTags] = useState<string[]>([])
    const [note, setNote] = useState('')
    const [todayEntries, setTodayEntries] = useState<MoodEntry[]>([])
    const [saving, setSaving] = useState(false)
    const [feedback, setFeedback] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    const loadToday = useCallback(async () => {
      try {
        const res = await host.connection.call<MoodListResponse>('mood.list', {
          yearMonth: currentMonth,
        })
        setTodayEntries(res.entries.filter((e) => formatDateKey(e.recordedAt) === todayKey))
      } catch {
        // Ignore transient load error during hot unmount
      }
    }, [currentMonth, todayKey])

    useEffect(() => {
      void loadToday()
    }, [loadToday])

    const toggleTag = (tag: string) => {
      setSelectedTags((prev) =>
        prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 8),
      )
    }

    const handleSave = async (levelOverride?: MoodEntry['level']) => {
      const level = levelOverride ?? selectedLevel
      if (!level || saving) return
      setSaving(true)
      setError(null)
      setFeedback(null)
      try {
        const entry = await host.connection.call<MoodEntry>('mood.record', {
          level,
          tags: selectedTags,
          note: note.trim() || undefined,
        })
        setTodayEntries((prev) => [...prev, entry])
        setSelectedLevel(null)
        setSelectedTags([])
        setNote('')
        const opt = getMoodOption(entry.level)
        setFeedback(`已轻轻记下此刻：${opt.emoji} ${opt.label}`)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setSaving(false)
      }
    }

    const handleDelete = async (entryId: string) => {
      try {
        await host.connection.call('mood.delete', { id: entryId, yearMonth: currentMonth })
        setTodayEntries((prev) => prev.filter((e) => e.id !== entryId))
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }

    return (
      <Card
        title="一键记心情"
        subtitle="点一下当下感受，不必勉强解释"
        action={
          <Button size="sm" variant="ghost" onClick={() => host.store.navigate('/mood')}>
            心情日历
          </Button>
        }
      >
        <div style={{ display: 'grid', gap: '12px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
              gap: '8px',
            }}
          >
            {MOOD_LEVELS.map((opt) => {
              const active = selectedLevel === opt.level
              return (
                <button
                  key={opt.level}
                  type="button"
                  disabled={saving}
                  onClick={() => setSelectedLevel(opt.level)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '10px 4px',
                    borderRadius: '10px',
                    cursor: saving ? 'not-allowed' : 'pointer',
                    border: active ? '1.5px solid var(--zj-accent)' : '1px solid var(--zj-border)',
                    background: active ? 'var(--zj-accent-soft)' : 'var(--zj-surface)',
                    color: 'var(--zj-text)',
                  }}
                >
                  <span style={{ fontSize: '22px', lineHeight: 1.2 }}>{opt.emoji}</span>
                  <span style={{ fontSize: '12px', color: 'var(--zj-muted)' }}>{opt.label}</span>
                </button>
              )
            })}
          </div>

          {selectedLevel !== null && (
            <div style={{ display: 'grid', gap: '10px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {PRESET_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag)
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      style={{
                        padding: '4px 10px',
                        fontSize: '12px',
                        borderRadius: '999px',
                        cursor: 'pointer',
                        border: active
                          ? '1px solid var(--zj-accent)'
                          : '1px solid var(--zj-border)',
                        background: active ? 'var(--zj-accent-soft)' : 'var(--zj-surface-subtle)',
                        color: active ? 'var(--zj-accent)' : 'var(--zj-muted)',
                      }}
                    >
                      {tag}
                    </button>
                  )
                })}
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <Input
                  placeholder="顺手写一句备注（可选）..."
                  value={note}
                  maxLength={300}
                  onChange={(e) => setNote(e.target.value)}
                />
                <Button
                  size="sm"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  style={{ whiteSpace: 'nowrap' }}
                >
                  {saving ? '记录中...' : '记下'}
                </Button>
              </div>
            </div>
          )}

          {feedback && <Notice tone="success">{feedback}</Notice>}
          {error && <Notice tone="danger">{error}</Notice>}

          {todayEntries.length > 0 && (
            <div
              style={{
                display: 'grid',
                gap: '6px',
                paddingTop: '8px',
                borderTop: '1px solid var(--zj-border)',
              }}
            >
              <div style={{ fontSize: '12px', color: 'var(--zj-muted)' }}>今日已记</div>
              {todayEntries.map((entry) => {
                const opt = getMoodOption(entry.level)
                return (
                  <div
                    key={entry.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      padding: '6px 10px',
                      borderRadius: '8px',
                      background: 'var(--zj-surface-subtle)',
                      fontSize: '13px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <span>{opt.emoji}</span>
                      <span style={{ fontWeight: 500 }}>{opt.label}</span>
                      <span style={{ fontSize: '12px', color: 'var(--zj-muted)' }}>
                        {formatTime(entry.recordedAt)}
                      </span>
                      {entry.tags.map((tag) => (
                        <Badge key={tag}>{tag}</Badge>
                      ))}
                      {entry.note && (
                        <span style={{ color: 'var(--zj-muted)' }}>· {entry.note}</span>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleDelete(entry.id)}
                      style={{ padding: '2px 6px', fontSize: '12px' }}
                    >
                      删除
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </Card>
    )
  }

  function MoodCalendarPage() {
    const [yearMonth, setYearMonth] = useState(() => formatYearMonth(new Date()))
    const [entries, setEntries] = useState<MoodEntry[]>([])
    const [selectedDate, setSelectedDate] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    const loadMonth = useCallback(async (ym: string) => {
      setError(null)
      try {
        const res = await host.connection.call<MoodListResponse>('mood.list', { yearMonth: ym })
        setEntries(res.entries)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }, [])

    useEffect(() => {
      void loadMonth(yearMonth)
    }, [yearMonth, loadMonth])

    const handleDelete = async (entryId: string) => {
      try {
        await host.connection.call('mood.delete', { id: entryId, yearMonth })
        setEntries((prev) => prev.filter((e) => e.id !== entryId))
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }

    const entriesByDate = new Map<string, MoodEntry[]>()
    for (const entry of entries) {
      const key = formatDateKey(entry.recordedAt)
      const list = entriesByDate.get(key) ?? []
      list.push(entry)
      entriesByDate.set(key, list)
    }

    const cells = buildMonthGrid(yearMonth)
    const activeDayEntries = selectedDate ? (entriesByDate.get(selectedDate) ?? []) : []

    return (
      <div style={{ display: 'grid', gap: '16px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '20px' }}>心情日历</h2>
            <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--zj-muted)' }}>
              记录过的日子留下印记，没记录的日子安静留白。
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setSelectedDate(null)
                setYearMonth((prev) => shiftYearMonth(prev, -1))
              }}
            >
              上个月
            </Button>
            <span
              style={{ fontSize: '14px', fontWeight: 600, minWidth: '80px', textAlign: 'center' }}
            >
              {yearMonth}
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setSelectedDate(null)
                setYearMonth((prev) => shiftYearMonth(prev, 1))
              }}
            >
              下个月
            </Button>
          </div>
        </div>

        {error && <Notice tone="danger">{error}</Notice>}

        <Card>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: '8px',
              marginBottom: '8px',
            }}
          >
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                style={{
                  textAlign: 'center',
                  fontSize: '12px',
                  color: 'var(--zj-muted)',
                  padding: '4px 0',
                }}
              >
                {label}
              </div>
            ))}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: '8px',
            }}
          >
            {cells.map((cell) => {
              if (cell.day === null || cell.dateKey === null) {
                return <div key={cell.key} style={{ minHeight: '64px' }} />
              }

              const dayEntries = entriesByDate.get(cell.dateKey) ?? []
              const hasRecords = dayEntries.length > 0
              const isSelected = selectedDate === cell.dateKey

              if (!hasRecords) {
                return (
                  <div
                    key={cell.key}
                    style={{
                      minHeight: '64px',
                      padding: '8px',
                      borderRadius: '10px',
                      background: 'var(--zj-surface)',
                      border: '1px solid transparent',
                    }}
                  >
                    <span style={{ fontSize: '12px', color: 'var(--zj-muted)' }}>{cell.day}</span>
                  </div>
                )
              }

              const latest = dayEntries[dayEntries.length - 1]
              const opt = latest ? getMoodOption(latest.level) : null

              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateKey)}
                  style={{
                    minHeight: '64px',
                    padding: '8px',
                    borderRadius: '10px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    border: isSelected
                      ? '1.5px solid var(--zj-accent)'
                      : '1px solid var(--zj-border)',
                    background: isSelected ? 'var(--zj-accent-soft)' : 'var(--zj-surface-subtle)',
                    color: 'var(--zj-text)',
                  }}
                >
                  <span style={{ fontSize: '12px', color: 'var(--zj-muted)' }}>{cell.day}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ fontSize: '18px', lineHeight: 1 }}>{opt?.emoji}</span>
                    {dayEntries.length > 1 && (
                      <span style={{ fontSize: '11px', color: 'var(--zj-muted)' }}>
                        +{dayEntries.length - 1}
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </Card>

        {selectedDate && activeDayEntries.length > 0 && (
          <Card title={`${selectedDate} 心情记录`}>
            <div style={{ display: 'grid', gap: '8px' }}>
              {activeDayEntries.map((entry) => {
                const opt = getMoodOption(entry.level)
                return (
                  <div
                    key={entry.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: 'var(--zj-surface-subtle)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '14px',
                      }}
                    >
                      <span>{opt.emoji}</span>
                      <span style={{ fontWeight: 500 }}>{opt.label}</span>
                      <span style={{ fontSize: '12px', color: 'var(--zj-muted)' }}>
                        {formatTime(entry.recordedAt)}
                      </span>
                      {entry.tags.map((tag) => (
                        <Badge key={tag}>{tag}</Badge>
                      ))}
                      {entry.note && (
                        <span style={{ color: 'var(--zj-muted)' }}>— {entry.note}</span>
                      )}
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => void handleDelete(entry.id)}>
                      删除
                    </Button>
                  </div>
                )
              })}
            </div>
          </Card>
        )}
      </div>
    )
  }

  host.ctx.effect(() =>
    host.slots.registerList('home.widgets', id, {
      id: 'widget.mood-picker',
      title: '一键记心情',
      order: 5,
      component: MoodPickerWidget,
    }),
  )

  host.ctx.effect(() =>
    host.slots.registerList('sidebar.nav', id, {
      id: 'nav.mood',
      label: '心情日历',
      route: '/mood',
      order: 20,
    }),
  )

  host.ctx.effect(() =>
    host.slots.registerKeyed('page.routes', id, '/mood', {
      route: '/mood',
      title: '心情日历',
      component: MoodCalendarPage,
    }),
  )
}
