import { useCallback, useEffect, useState } from 'react'
import { Calendar, Moon, RefreshCw, Settings, Sun, Upload } from 'lucide-react'
import type { AppSettings, CalendarDaySummary, DailyReportResponse } from '../../../shared/ui/types'
import { DeviceUsageGrid } from './components/DeviceUsageGrid'
import { EventLedger } from './components/EventLedger'
import { IPhoneImportModal } from './components/IPhoneImportModal'
import { SettingsModal } from './components/SettingsModal'
import { useTheme } from './hooks/useTheme'

const DEFAULT_SETTINGS: AppSettings = {
  cutoff_hour: 4,
  cutoff_minute: 0,
  idle_timeout_minutes: 15,
}

export default function App() {
  const { theme, toggleTheme } = useTheme()
  const [selectedDay, setSelectedDay] = useState<string>('today')
  const [reloadNonce, setReloadNonce] = useState(0)
  const [report, setReport] = useState<DailyReportResponse | null>(null)
  const [calendar, setCalendar] = useState<CalendarDaySummary[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [showIPhoneModal, setShowIPhoneModal] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const refresh = useCallback(() => setReloadNonce((n) => n + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError(null)

    Promise.all([
      fetch(`/api/v1/days/${selectedDay}`, { signal: controller.signal }),
      fetch('/api/v1/days?limit=30', { signal: controller.signal }),
    ])
      .then(async ([repRes, calRes]) => {
        if (!repRes.ok) throw new Error(`获取当日报表失败 (${repRes.status})`)
        if (!calRes.ok) throw new Error(`获取日历列表失败 (${calRes.status})`)
        const [repData, calData] = (await Promise.all([repRes.json(), calRes.json()])) as [
          DailyReportResponse,
          CalendarDaySummary[],
        ]
        setReport(repData)
        setCalendar(calData)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setLoadError(err instanceof Error ? err.message : '加载数据失败，请检查服务器连接')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [selectedDay, reloadNonce])

  async function handleSaveSettings(cfg: AppSettings) {
    const res = await fetch('/api/v1/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cfg),
    })
    if (res.ok) {
      setShowSettings(false)
      setToast('系统作息分界点与防挂机配置已保存')
      refresh()
    } else {
      const data = await res.json().catch(() => ({}))
      setToast(`保存失败：${data.error || res.status}`)
    }
  }

  async function handleSubmitIPhone(text: string) {
    const res = await fetch('/api/v1/iphone/screentime', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      setShowIPhoneModal(false)
      setToast(`iPhone 屏幕使用时间已入库：${data.day_date}（${data.parsed_label}）`)
      refresh()
    } else {
      setToast(`解析失败：${data.error || '未知错误'}`)
    }
  }

  return (
    <div className="min-h-screen bg-base text-ink transition-colors">
      <header className="sticky top-0 z-20 border-b border-line bg-base/90 backdrop-blur-lg">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/favicon.png" alt="Orange-Time" className="w-9 h-9 rounded-xl shadow-sm border border-line" />
            <div>
              <h1 className="text-base font-bold tracking-tight text-ink">Orange-Time 每日时间账本</h1>
              <p className="text-xs text-ink-secondary">
                当前作息日：{report?.day.day_date || '...'} · 分界点{' '}
                {String(report?.settings.cutoff_hour ?? 4).padStart(2, '0')}:
                {String(report?.settings.cutoff_minute ?? 0).padStart(2, '0')}（严格一刀切）
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className="ot-btn-secondary p-2 rounded-lg"
              title={theme === 'light' ? '切换到暗色模式' : '切换到明亮模式'}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-brand-text" />}
            </button>
            <button
              onClick={() => setShowIPhoneModal(true)}
              className="ot-btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5 text-brand" /> 导入 iPhone 文本
            </button>
            <button
              onClick={() => setShowSettings(true)}
              className="ot-btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5"
            >
              <Settings className="w-3.5 h-3.5" /> 规则设置
            </button>
            <button onClick={refresh} className="ot-btn-secondary p-2 rounded-lg" title="刷新">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {loadError && (
          <div className="px-4 py-2.5 rounded-xl bg-danger-soft border border-danger-border text-sm text-danger-text flex items-center justify-between gap-2">
            <span>{loadError}</span>
            <button onClick={refresh} className="text-xs font-semibold underline hover:opacity-80">
              重试
            </button>
          </div>
        )}

        {toast && (
          <div className="px-4 py-2.5 rounded-xl bg-brand-soft border border-brand-border text-sm text-brand-text flex items-center justify-between">
            <span>{toast}</span>
            <button onClick={() => setToast(null)} className="text-xs hover:opacity-75">
              关闭
            </button>
          </div>
        )}

        <section className="flex items-center gap-2 overflow-x-auto pb-1">
          <div className="flex items-center gap-1.5 text-xs text-ink-secondary shrink-0 pr-1">
            <Calendar className="w-4 h-4" /> 近 30 天：
          </div>
          {calendar.map((c) => {
            const active = report?.day.day_date === c.day_date
            return (
              <button
                key={c.day_date}
                onClick={() => setSelectedDay(c.day_date)}
                className={`px-3 py-1.5 rounded-xl text-xs shrink-0 border transition flex items-center gap-2 ${
                  active
                    ? 'bg-brand-soft border-brand-border text-brand-text font-semibold'
                    : 'ot-card text-ink-secondary hover:bg-hover'
                }`}
              >
                <span className="font-mono">{c.day_date.slice(5)}</span>
                <span className="text-[11px] text-success-text">✅{c.success_event_count}</span>
                {c.failed_event_count > 0 && (
                  <span className="text-[11px] text-danger-text">❌{c.failed_event_count}</span>
                )}
              </button>
            )
          })}
        </section>

        <DeviceUsageGrid usages={report?.usages || []} />
        <EventLedger day={report?.day ?? null} events={report?.events || []} />
      </main>

      {showSettings && (
        <SettingsModal
          initialSettings={report?.settings ?? DEFAULT_SETTINGS}
          onClose={() => setShowSettings(false)}
          onSave={handleSaveSettings}
        />
      )}

      {showIPhoneModal && (
        <IPhoneImportModal onClose={() => setShowIPhoneModal(false)} onSubmit={handleSubmitIPhone} />
      )}
    </div>
  )
}
