import { useEffect, useState } from 'react'
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Gamepad2,
  Laptop,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  Smartphone,
  Sun,
  Upload,
  XCircle,
} from 'lucide-react'

type Theme = 'light' | 'dark'
const THEME_KEY = 'orange-time-theme'

function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // ignore
  }
  return 'light'
}

interface LogicalDay {
  day_date: string
  start_at: string
  end_at: string
  is_settled: boolean
  success_event_count: number
  failed_event_count: number
}

interface DeviceDailyUsage {
  id: string
  day_date: string
  device_id: string
  device_name?: string
  os_type?: 'windows' | 'macos' | 'ios'
  active_sec: number
  source: string
  updated_at: string
}

interface TimeEvent {
  id: string
  day_date: string
  game_title: string
  study_title: string
  total_game_sec: number
  total_study_sec: number
  status: 'RUNNING' | 'PAUSED_RELAY' | 'SUCCESS' | 'FAILED'
  close_trigger?: string
  created_offline: boolean
  created_at: string
  closed_at?: string
}

interface EventSegment {
  id: string
  event_id: string
  device_id: string
  device_name?: string
  phase: 'GAME' | 'STUDY'
  start_at: string
  end_at?: string
  duration_sec: number
  stop_reason?: string
}

interface EventWithSegments {
  event: TimeEvent
  segments: EventSegment[]
}

interface AppSettings {
  cutoff_hour: number
  cutoff_minute: number
  idle_timeout_minutes: number
}

interface DailyReportResponse {
  day: LogicalDay
  usages: DeviceDailyUsage[]
  events: EventWithSegments[]
  settings: AppSettings
}

interface CalendarDaySummary {
  day_date: string
  success_event_count: number
  failed_event_count: number
  total_study_sec: number
  total_game_sec: number
  total_device_sec: number
}

function fmtHM(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h}小时 ${m}分钟`
  return `${m}分钟`
}

function fmtHMS(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return [h, m, r].map((v) => String(v).padStart(2, '0')).join(':')
}

function fmtClock(iso?: string): string {
  if (!iso) return '进行中'
  const d = new Date(iso)
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function eventKindLabel(ev: TimeEvent): string {
  if (ev.total_game_sec > 0 && ev.total_study_sec > 0) return '复合对冲（游戏 + 学习）'
  if (ev.total_game_sec === 0) return ev.created_offline ? '外出单独学习' : '单独学习'
  return '单独游戏'
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const [selectedDay, setSelectedDay] = useState<string>('today')
  const [report, setReport] = useState<DailyReportResponse | null>(null)
  const [calendar, setCalendar] = useState<CalendarDaySummary[]>([])
  const [expandedEvent, setExpandedEvent] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showSettings, setShowSettings] = useState(false)
  const [draftSettings, setDraftSettings] = useState<AppSettings>({
    cutoff_hour: 4,
    cutoff_minute: 0,
    idle_timeout_minutes: 15,
  })
  const [showIPhoneModal, setShowIPhoneModal] = useState(false)
  const [iphoneText, setIPhoneText] = useState('')
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // ignore
    }
  }, [theme])

  async function loadAll(dayKey: string) {
    setLoading(true)
    try {
      const [repRes, calRes] = await Promise.all([
        fetch(`/api/v1/days/${dayKey}`),
        fetch('/api/v1/days?limit=30'),
      ])
      if (repRes.ok) {
        const data: DailyReportResponse = await repRes.json()
        setReport(data)
        setDraftSettings(data.settings)
      }
      if (calRes.ok) {
        setCalendar(await calRes.json())
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll(selectedDay)
  }, [selectedDay])

  async function handleSaveSettings() {
    const res = await fetch('/api/v1/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draftSettings),
    })
    if (res.ok) {
      setShowSettings(false)
      setToast('系统作息分界点与防挂机配置已保存')
      loadAll(selectedDay)
    }
  }

  async function handleSubmitIPhone() {
    if (!iphoneText.trim()) return
    const res = await fetch('/api/v1/iphone/screentime', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: iphoneText }),
    })
    const data = await res.json()
    if (res.ok) {
      setShowIPhoneModal(false)
      setIPhoneText('')
      setToast(`iPhone 屏幕使用时间已入库：${data.day_date}（${data.parsed_label}）`)
      loadAll(selectedDay)
    } else {
      setToast(`解析失败：${data.error || '未知错误'}`)
    }
  }

  const usages = report?.usages || []
  const events = report?.events || []
  const totalDeviceSec = usages.reduce((acc, u) => acc + u.active_sec, 0)
  const totalStudySec = events.reduce((acc, e) => acc + e.event.total_study_sec, 0)
  const totalGameSec = events.reduce((acc, e) => acc + e.event.total_game_sec, 0)
  const settledTotal = (report?.day.success_event_count || 0) + (report?.day.failed_event_count || 0)
  const passRate = settledTotal > 0 ? Math.round(((report?.day.success_event_count || 0) / settledTotal) * 100) : 100

  return (
    <div className="min-h-screen bg-[#FFFBF5] text-stone-900 dark:bg-[#12100E] dark:text-stone-100 transition-colors">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-orange-200/80 dark:border-orange-500/15 bg-[#FFFBF5]/85 dark:bg-[#161311]/85 backdrop-blur-lg">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/favicon.png"
              alt="Orange-Time"
              className="w-9 h-9 rounded-xl shadow-md border border-orange-200 dark:border-orange-500/25"
            />
            <div>
              <h1 className="text-base font-bold tracking-tight">Orange-Time 每日时间账本</h1>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                当前作息日：{report?.day.day_date || '...'} · 分界点{' '}
                {String(report?.settings.cutoff_hour ?? 4).padStart(2, '0')}:
                {String(report?.settings.cutoff_minute ?? 0).padStart(2, '0')}（严格一刀切）
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="p-2 rounded-lg bg-white hover:bg-orange-50 dark:bg-[#1C1917] dark:hover:bg-orange-500/15 text-stone-600 dark:text-orange-300 border border-orange-200 dark:border-stone-700 transition"
              title={theme === 'light' ? '切换到暗色模式' : '切换到明亮模式'}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
            </button>
            <button
              onClick={() => setShowIPhoneModal(true)}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-orange-50 dark:bg-[#1C1917] dark:hover:bg-orange-500/15 text-xs font-medium text-stone-700 dark:text-stone-200 flex items-center gap-1.5 border border-orange-200 dark:border-stone-700"
            >
              <Upload className="w-3.5 h-3.5 text-orange-500 dark:text-orange-400" /> 导入 iPhone 文本
            </button>
            <button
              onClick={() => setShowSettings(true)}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-orange-50 dark:bg-[#1C1917] dark:hover:bg-orange-500/15 text-xs font-medium text-stone-700 dark:text-stone-200 flex items-center gap-1.5 border border-orange-200 dark:border-stone-700"
            >
              <Settings className="w-3.5 h-3.5" /> 规则设置
            </button>
            <button
              onClick={() => loadAll(selectedDay)}
              className="p-2 rounded-lg bg-white hover:bg-orange-50 dark:bg-[#1C1917] dark:hover:bg-orange-500/15 text-stone-600 dark:text-stone-300 border border-orange-200 dark:border-stone-700"
              title="刷新"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {toast && (
          <div className="px-4 py-2.5 rounded-xl bg-orange-100/90 dark:bg-orange-500/15 border border-orange-200 dark:border-orange-500/30 text-sm text-orange-900 dark:text-orange-200 flex items-center justify-between">
            <span>{toast}</span>
            <button
              onClick={() => setToast(null)}
              className="text-xs text-orange-700 dark:text-orange-300 hover:text-stone-900 dark:hover:text-white"
            >
              关闭
            </button>
          </div>
        )}

        {/* Calendar Ribbon */}
        <section className="flex items-center gap-2 overflow-x-auto pb-1">
          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 shrink-0 pr-1">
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
                    ? 'bg-orange-500/15 dark:bg-orange-500/20 border-orange-500 dark:border-orange-400 text-orange-950 dark:text-orange-100 font-semibold'
                    : 'bg-white dark:bg-[#1C1917] border-orange-200/80 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:border-orange-300 dark:hover:border-orange-500/30'
                }`}
              >
                <span className="font-mono">{c.day_date.slice(5)}</span>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  ✅{c.success_event_count}
                </span>
                {c.failed_event_count > 0 && (
                  <span className="text-[11px] text-rose-600 dark:text-rose-400">
                    ❌{c.failed_event_count}
                  </span>
                )}
              </button>
            )
          })}
        </section>

        {/* TRACK 1: Device Daily Active Time */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Clock className="w-4 h-4 text-orange-500 dark:text-sky-400" />
              全设备当日活跃总时长（电脑后台静默统计 + iPhone 屏幕时间）
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              全设备合计：
              <strong className="text-slate-900 dark:text-slate-100 font-mono">{fmtHM(totalDeviceSec)}</strong>
            </span>
          </div>

          {usages.length === 0 ? (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900/70 border border-orange-200/70 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
              当日暂无设备活跃时长上报（桌面客户端开机运行或 iPhone 快捷指令分享后将自动出现在此处）
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {usages.map((u) => {
                const pct = totalDeviceSec > 0 ? Math.round((u.active_sec / totalDeviceSec) * 100) : 0
                const isIOS = u.os_type === 'ios'
                const isMac = u.os_type === 'macos'
                return (
                  <div
                    key={u.id}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-orange-200/70 dark:border-slate-800 shadow-sm flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {isIOS ? (
                          <Smartphone className="w-4 h-4 text-orange-500 dark:text-sky-400" />
                        ) : isMac ? (
                          <Laptop className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                        ) : (
                          <Monitor className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        )}
                        <span className="font-semibold text-sm">{u.device_name || u.device_id}</span>
                      </div>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-orange-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                        {u.source === 'IOS_SHORTCUT' ? 'iPhone 截屏同步' : '后台静默采集'}
                      </span>
                    </div>
                    <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                      {fmtHM(u.active_sec)}
                    </div>
                    <div className="h-1.5 rounded-full bg-orange-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${isIOS ? 'bg-orange-500 dark:bg-sky-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* TRACK 2: Daily Event Compliance Ledger */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              当日自律事件账本（以事件为单位 · 1:1 成败判定）
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-emerald-700 dark:text-emerald-400">
                📖 总学习 <strong className="font-mono">{fmtHM(totalStudySec)}</strong>
              </span>
              <span className="text-violet-700 dark:text-violet-400">
                🎮 总游戏 <strong className="font-mono">{fmtHM(totalGameSec)}</strong>
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-orange-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                事件达标率 <strong className="text-slate-900 dark:text-white font-mono">{passRate}%</strong>（✅{' '}
                {report?.day.success_event_count || 0} / ❌ {report?.day.failed_event_count || 0}）
              </span>
            </div>
          </div>

          {events.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900/70 border border-orange-200/70 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
              当日尚未记录任何学习或游戏事件
            </div>
          ) : (
            <div className="space-y-2.5">
              {events.map(({ event: ev, segments }) => {
                const isExpanded = expandedEvent === ev.id
                const isSuccess = ev.status === 'SUCCESS'
                const isFailed = ev.status === 'FAILED'
                return (
                  <div
                    key={ev.id}
                    className="rounded-2xl bg-white dark:bg-slate-900/90 border border-orange-200/70 dark:border-slate-800 shadow-sm overflow-hidden"
                  >
                    <button
                      onClick={() => setExpandedEvent(isExpanded ? null : ev.id)}
                      className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-orange-50/50 dark:hover:bg-slate-800/40 transition"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {isSuccess ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                              <CheckCircle2 className="w-3.5 h-3.5" /> 成功
                            </span>
                          ) : isFailed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
                              <XCircle className="w-3.5 h-3.5" /> 失败
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                              {ev.status === 'RUNNING' ? '计时中' : '暂停待接力'}
                            </span>
                          )}
                          <span className="text-xs px-2 py-0.5 rounded-md bg-orange-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                            {eventKindLabel(ev)}
                          </span>
                          <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {ev.game_title && `🎮 ${ev.game_title}`}
                            {ev.game_title && ev.study_title && '  ⇄  '}
                            {ev.study_title && `📖 ${ev.study_title}`}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          创建于 {fmtClock(ev.created_at)}
                          {ev.closed_at && ` · 完结于 ${fmtClock(ev.closed_at)}`}
                          {ev.close_trigger === 'HARD_CUTOFF' && ' · 作息分界点一刀切结算'}
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        {ev.total_game_sec > 0 && (
                          <div className="text-right">
                            <div className="text-[11px] text-violet-700 dark:text-violet-300 flex items-center justify-end gap-1">
                              <Gamepad2 className="w-3 h-3" /> 游戏
                            </div>
                            <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                              {fmtHMS(ev.total_game_sec)}
                            </div>
                          </div>
                        )}
                        {ev.total_study_sec > 0 && (
                          <div className="text-right">
                            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center justify-end gap-1">
                              <BookOpen className="w-3 h-3" /> 学习
                            </div>
                            <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                              {fmtHMS(ev.total_study_sec)}
                            </div>
                          </div>
                        )}
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </button>

                    {isExpanded && segments && segments.length > 0 && (
                      <div className="px-4 pb-4 pt-2 border-t border-orange-100 dark:border-slate-800/80 bg-orange-50/40 dark:bg-slate-950/50 space-y-1.5">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          跨设备计时切片明细
                        </div>
                        {segments.map((seg) => (
                          <div
                            key={seg.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900/90 border border-orange-100 dark:border-slate-800/70"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-semibold ${
                                  seg.phase === 'GAME'
                                    ? 'text-violet-700 dark:text-violet-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {seg.phase === 'GAME' ? '🎮 游戏' : '📖 学习'}
                              </span>
                              <span className="text-slate-700 dark:text-slate-300">
                                {seg.device_name || seg.device_id}
                              </span>
                              <span className="text-slate-500 font-mono">
                                {fmtClock(seg.start_at)} ~ {fmtClock(seg.end_at)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 font-mono">
                              <span className="text-slate-800 dark:text-slate-200">{fmtHMS(seg.duration_sec)}</span>
                              {seg.stop_reason && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                  {seg.stop_reason}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </main>

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/40 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-orange-200 dark:border-slate-700 p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold">全局作息与防挂机规则</h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs text-slate-500 dark:text-slate-400">每日分界小时 (0~23)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={draftSettings.cutoff_hour}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, cutoff_hour: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-orange-50/50 dark:bg-slate-950 border border-orange-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500 dark:text-slate-400">每日分界分钟 (0~59)</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={draftSettings.cutoff_minute}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, cutoff_minute: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-orange-50/50 dark:bg-slate-950 border border-orange-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                防挂机自动暂停阈值（推荐 15~20 分钟）
              </span>
              <input
                type="number"
                min={5}
                max={60}
                value={draftSettings.idle_timeout_minutes}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, idle_timeout_minutes: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl bg-orange-50/50 dark:bg-slate-950 border border-orange-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowSettings(false)}
                className="px-4 py-2 rounded-xl bg-orange-100 hover:bg-orange-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-sm text-slate-700 dark:text-slate-300"
              >
                取消
              </button>
              <button
                onClick={handleSaveSettings}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-sm font-semibold text-white shadow-sm"
              >
                保存生效
              </button>
            </div>
          </div>
        </div>
      )}

      {/* iPhone Screen Time Quick Import Modal */}
      {showIPhoneModal && (
        <div className="fixed inset-0 z-50 bg-black/40 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-orange-200 dark:border-slate-700 p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold">手动测试 / 补录 iPhone 屏幕使用时间</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              粘贴 iPhone 截屏提取的文字（支持“今天 / 昨天 / X月X日”及“4小时32分钟 / 4h 32m”格式），效果与 iPhone 快捷指令上传完全一致。
            </p>
            <textarea
              rows={4}
              value={iphoneText}
              onChange={(e) => setIPhoneText(e.target.value)}
              placeholder={'屏幕使用时间\n今天, 12月2日\n4小时32分钟'}
              className="w-full px-3 py-2 rounded-xl bg-orange-50/50 dark:bg-slate-950 border border-orange-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 dark:focus:border-sky-500"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowIPhoneModal(false)}
                className="px-4 py-2 rounded-xl bg-orange-100 hover:bg-orange-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-sm text-slate-700 dark:text-slate-300"
              >
                取消
              </button>
              <button
                onClick={handleSubmitIPhone}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-sm font-semibold text-white shadow-sm"
              >
                解析并入库
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
