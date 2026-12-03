import { useCallback, useEffect, useState } from 'react'
import { Calendar, KeyRound, Moon, RefreshCw, Settings, Sun, Upload } from 'lucide-react'
import type { AppSettings, CalendarDaySummary, DailyReportResponse } from '../../../shared/ui/types'
import {
  apiFetch,
  bootstrapTokenFromURL,
  getStoredToken,
  setStoredToken,
  UnauthorizedError,
} from './api'
import { ActivityHeatmap } from './components/ActivityHeatmap'
import { DeviceUsageGrid } from './components/DeviceUsageGrid'
import { EventLedger } from './components/EventLedger'
import { IPhoneImportModal } from './components/IPhoneImportModal'
import { Modal } from './components/Modal'
import { SettingsModal } from './components/SettingsModal'
import { useTheme } from './hooks/useTheme'

bootstrapTokenFromURL()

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
  const [needsAuth, setNeedsAuth] = useState(false)
  const [tokenInput, setTokenInput] = useState(() => getStoredToken())
  const [authError, setAuthError] = useState<string | null>(null)
  const [showTokenModal, setShowTokenModal] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showIPhoneModal, setShowIPhoneModal] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const refresh = useCallback(() => setReloadNonce((n) => n + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError(null)

    Promise.all([
      apiFetch(`/api/v1/days/${selectedDay}`, { signal: controller.signal }),
      apiFetch('/api/v1/days?limit=365', { signal: controller.signal }),
    ])
      .then(async ([repRes, calRes]) => {
        if (!repRes.ok) throw new Error(`获取当日报表失败 (${repRes.status})`)
        if (!calRes.ok) throw new Error(`获取日历列表失败 (${calRes.status})`)
        const [repData, calData] = (await Promise.all([repRes.json(), calRes.json()])) as [
          DailyReportResponse,
          CalendarDaySummary[],
        ]
        setNeedsAuth(false)
        setAuthError(null)
        setReport(repData)
        setCalendar(calData)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (err instanceof UnauthorizedError) {
          setNeedsAuth(true)
          if (getStoredToken()) {
            setAuthError('当前 API Token 校验未通过，请重新输入')
          }
          return
        }
        setLoadError(err instanceof Error ? err.message : '加载数据失败，请检查服务器连接')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [selectedDay, reloadNonce])

  function handleApplyToken() {
    setStoredToken(tokenInput)
    setAuthError(null)
    setShowTokenModal(false)
    refresh()
  }

  async function handleSaveSettings(cfg: AppSettings) {
    try {
      const res = await apiFetch('/api/v1/settings', {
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
    } catch (err) {
      if (err instanceof UnauthorizedError) setNeedsAuth(true)
    }
  }

  async function handleSubmitIPhone(text: string) {
    try {
      const res = await apiFetch('/api/v1/iphone/screentime', {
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
    } catch (err) {
      if (err instanceof UnauthorizedError) setNeedsAuth(true)
    }
  }

  if (needsAuth) {
    return (
      <div className="min-h-screen bg-base text-ink flex items-center justify-center p-4">
        <div className="ot-card w-full max-w-sm rounded-2xl p-6 space-y-4 shadow-xl">
          <div className="flex items-center gap-3">
            <img src="/favicon.png" alt="Orange-Time" className="w-10 h-10 rounded-xl border border-line" />
            <div>
              <h1 className="text-base font-bold text-ink">Orange-Time 访问验证</h1>
              <p className="text-xs text-ink-secondary">服务端已开启 API Token 鉴权</p>
            </div>
          </div>

          {authError && (
            <div className="px-3 py-2 rounded-xl bg-danger-soft border border-danger-border text-xs text-danger-text">
              {authError}
            </div>
          )}

          <label className="block space-y-1.5 text-xs">
            <span className="text-ink-secondary">API Token</span>
            <input
              type="password"
              autoFocus
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleApplyToken()}
              placeholder="请输入服务端配置的 API_TOKEN"
              className="ot-input px-3 py-2 rounded-xl text-sm font-mono"
            />
          </label>

          <button onClick={handleApplyToken} className="ot-btn-primary w-full py-2.5 rounded-xl text-sm shadow-sm">
            验证并进入账本
          </button>
        </div>
      </div>
    )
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
              <span key={theme} className="inline-flex ot-icon-pop">
                {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-brand-text" />}
              </span>
            </button>
            <button
              onClick={() => {
                setTokenInput(getStoredToken())
                setShowTokenModal(true)
              }}
              className="ot-btn-secondary p-2 rounded-lg"
              title="配置 API Token"
            >
              <KeyRound className="w-4 h-4" />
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
          <div className="ot-slide-down px-4 py-2.5 rounded-xl bg-danger-soft border border-danger-border text-sm text-danger-text flex items-center justify-between gap-2">
            <span>{loadError}</span>
            <button onClick={refresh} className="text-xs font-semibold underline hover:opacity-80">
              重试
            </button>
          </div>
        )}

        {toast && (
          <div className="ot-slide-down px-4 py-2.5 rounded-xl bg-brand-soft border border-brand-border text-sm text-brand-text flex items-center justify-between">
            <span>{toast}</span>
            <button onClick={() => setToast(null)} className="text-xs hover:opacity-75">
              关闭
            </button>
          </div>
        )}

        <ActivityHeatmap
          calendar={calendar}
          selectedDate={report?.day.day_date || ''}
          theme={theme}
          loading={loading}
          onSelectDay={setSelectedDay}
        />

        <section className="flex items-center gap-2 overflow-x-auto pb-1">
          <div className="flex items-center gap-1.5 text-xs text-ink-secondary shrink-0 pr-1">
            <Calendar className="w-4 h-4" /> 近 30 天快捷切换：
          </div>
          {calendar.slice(0, 30).map((c) => {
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

      {showTokenModal && (
        <Modal title="配置 API Token" onClose={() => setShowTokenModal(false)}>
          <label className="block space-y-1.5 text-xs">
            <span className="text-ink-secondary">服务端 API_TOKEN（留空则清除本地保存的 Token）</span>
            <input
              type="password"
              autoFocus
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleApplyToken()}
              className="ot-input px-3 py-2 rounded-xl text-sm font-mono"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button onClick={() => setShowTokenModal(false)} className="ot-btn-secondary px-4 py-2 rounded-xl text-sm">
              取消
            </button>
            <button onClick={handleApplyToken} className="ot-btn-primary px-4 py-2 rounded-xl text-sm shadow-sm">
              保存并刷新
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
