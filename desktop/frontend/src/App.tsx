import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  Gamepad2,
  Minimize2,
  Maximize2,
  Moon,
  MousePointerClick,
  Pause,
  Play,
  RefreshCw,
  Settings,
  Sun,
  Wifi,
  WifiOff,
  X,
  ArrowRightLeft,
  AlertTriangle,
} from 'lucide-react'
import { bridge } from './api/bridge'
import type { ClientConfig, Phase, ServerStatusResult, ViewState } from './types'

type Theme = 'light' | 'dark'
const THEME_KEY = 'orange-time-theme'

function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // ignore storage errors
  }
  return 'light'
}

function formatHMS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':')
}

function formatHM(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const [state, setState] = useState<ViewState | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [phase, setPhase] = useState<Phase>('STUDY')
  const [titleInput, setTitleInput] = useState('')
  const [compact, setCompact] = useState(false)
  const [isMorphing, setIsMorphing] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [draftConfig, setDraftConfig] = useState<ClientConfig | null>(null)
  const [checkingServer, setCheckingServer] = useState(false)
  const [serverStatus, setServerStatus] = useState<ServerStatusResult | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // ignore
    }
  }, [theme])

  useEffect(() => {
    let mounted = true
    bridge.getViewState().then((vs) => {
      if (!mounted) return
      setState(vs)
      setPhase(vs.offline_study_only ? 'STUDY' : vs.config.default_phase || 'STUDY')
    })
    const unsub = bridge.subscribeState((vs) => {
      if (!mounted) return
      setState(vs)
      if (vs.offline_study_only) {
        setPhase('STUDY')
      }
    })
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => {
      mounted = false
      unsub()
      window.clearInterval(tick)
    }
  }, [])

  const liveTimers = useMemo(() => {
    const ev = state?.active_event
    const seg = state?.active_segment
    if (!ev) return { gameSec: 0, studySec: 0, segElapsed: 0 }
    let segElapsed = 0
    if (seg && !seg.end_at) {
      segElapsed = Math.max(0, Math.floor((nowMs - new Date(seg.start_at).getTime()) / 1000))
    }
    const gameSec = ev.total_game_sec + (seg && seg.phase === 'GAME' ? segElapsed : 0)
    const studySec = ev.total_study_sec + (seg && seg.phase === 'STUDY' ? segElapsed : 0)
    return { gameSec, studySec, segElapsed }
  }, [state, nowMs])

  if (!state) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-[#FFFBF5]/95 dark:bg-[#12100E]/95 rounded-2xl border border-orange-200/80 dark:border-orange-500/20 text-xs text-stone-500 dark:text-stone-400">
        正在连接 Orange-Time...
      </div>
    )
  }

  const activeEvent = state.active_event
  const activeSeg = state.active_segment
  const isOffline = state.offline_study_only
  const successCount = (state.today_events || []).filter((e) => e.status === 'SUCCESS').length
  const failedCount = (state.today_events || []).filter((e) => e.status === 'FAILED').length

  const remainingStudyNeeded = Math.max(0, liveTimers.gameSec - liveTimers.studySec)
  const isCompliantNow =
    liveTimers.studySec >= liveTimers.gameSec && (liveTimers.studySec > 0 || liveTimers.gameSec > 0)

  const activeOwnerName =
    state.devices?.find((d) => d.id === state.active_device_id)?.name || state.active_device_id

  async function handleStartNew() {
    if (busy) return
    const targetPhase: Phase = isOffline ? 'STUDY' : phase
    const trimmed = titleInput.trim() || (targetPhase === 'GAME' ? '游戏时间' : '专注学习')
    setBusy(true)
    try {
      await bridge.startEvent(
        targetPhase,
        targetPhase === 'GAME' ? trimmed : '',
        targetPhase === 'STUDY' ? trimmed : '',
      )
      setTitleInput('')
    } finally {
      setBusy(false)
    }
  }

  async function handleRelay(targetPhase: Phase) {
    if (busy || !activeEvent) return
    const finalPhase: Phase = isOffline ? 'STUDY' : targetPhase
    const trimmed = titleInput.trim()
    setBusy(true)
    try {
      await bridge.relayEvent(
        activeEvent.id,
        finalPhase,
        finalPhase === 'GAME' ? trimmed : '',
        finalPhase === 'STUDY' ? trimmed : '',
      )
      setTitleInput('')
    } finally {
      setBusy(false)
    }
  }

  async function handlePause() {
    if (busy) return
    setBusy(true)
    try {
      await bridge.pauseEvent()
    } finally {
      setBusy(false)
    }
  }

  async function handleFinish() {
    if (busy) return
    setBusy(true)
    try {
      await bridge.finishEvent()
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveSettings() {
    if (!draftConfig) return
    setBusy(true)
    try {
      await bridge.updateConfig(draftConfig)
      setShowSettings(false)
      setServerStatus(null)
    } finally {
      setBusy(false)
    }
  }

  async function handleCheckServer() {
    if (!draftConfig || checkingServer) return
    setCheckingServer(true)
    setServerStatus(null)
    try {
      const res = await bridge.checkServerStatus(draftConfig.server_url, draftConfig.api_token)
      setServerStatus(res)
    } finally {
      setCheckingServer(false)
    }
  }

  const recentChips = (isOffline || phase === 'STUDY' ? state.recent_studies : state.recent_games) || []

  function handleToggleCompact(nextCompact: boolean) {
    if (isMorphing) return
    setIsMorphing(true)
    if (nextCompact) {
      window.setTimeout(async () => {
        setCompact(true)
        await bridge.setCompactMode(true)
        setIsMorphing(false)
      }, 130)
    } else {
      window.setTimeout(async () => {
        await bridge.setCompactMode(false)
        setCompact(false)
        setIsMorphing(false)
      }, 110)
    }
  }

  // Compact capsule view for gaming/focus minimal footprint
  if (compact) {
    const runningPhase = activeSeg?.phase
    return (
      <div
        className={`wails-drag h-full w-full px-3 flex items-center justify-between gap-2 bg-[#FFFBF5]/95 dark:bg-[#161311]/95 backdrop-blur-xl rounded-2xl border border-orange-200/90 dark:border-orange-500/25 shadow-xl transition-all duration-150 ease-out ${
          isMorphing ? 'opacity-0 scale-95' : 'animate-capsule-enter'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {runningPhase === 'GAME' ? (
            <Gamepad2 className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          ) : runningPhase === 'STUDY' ? (
            <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-orange-400 to-amber-500 shrink-0 shadow-sm" />
          )}
          <div className="flex flex-col leading-tight truncate">
            <span className="font-mono text-sm font-bold tracking-tight tabular-nums text-stone-900 dark:text-orange-50">
              {activeEvent
                ? formatHMS(runningPhase === 'GAME' ? liveTimers.gameSec : liveTimers.studySec)
                : '待机中'}
            </span>
            <span className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
              {activeEvent
                ? remainingStudyNeeded > 0
                  ? `还需学 ${formatHMS(remainingStudyNeeded)}`
                  : '当前事件已达标 ✅'
                : isOffline
                  ? '外出纯学习模式'
                  : '等待开始事件'}
            </span>
          </div>
        </div>
        <button
          onClick={() => handleToggleCompact(false)}
          className="wails-nodrag p-1.5 rounded-lg hover:bg-orange-100 dark:hover:bg-orange-500/15 text-stone-600 dark:text-orange-200/80"
          title="展开挂件"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    )
  }

  return (
    <div
      className={`h-full w-full flex flex-col bg-[#FFFBF5]/96 dark:bg-[#12100E]/96 backdrop-blur-xl rounded-2xl border border-orange-200/85 dark:border-orange-500/20 shadow-2xl overflow-hidden text-stone-900 dark:text-stone-100 transition-all duration-150 ease-out ${
        isMorphing ? 'opacity-0 scale-95' : 'animate-widget-enter'
      }`}
    >
      {/* Top Drag Header */}
      <div className="wails-drag px-3.5 py-2.5 flex items-center justify-between border-b border-orange-200/70 dark:border-orange-500/15 bg-gradient-to-r from-orange-50/90 to-amber-50/60 dark:from-[#1C1815] dark:to-[#181411]">
        <div className="flex items-center gap-2">
          {state.connected ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
              <Wifi className="w-3 h-3" /> 在线互斥
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/30">
              <WifiOff className="w-3 h-3" /> 外出纯学习
            </span>
          )}
          <span className="text-[11px] text-stone-500 dark:text-stone-400 font-mono">{state.today_date}</span>
        </div>

        <div className="wails-nodrag flex items-center gap-1">
          <button
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            className="p-1.5 rounded-lg hover:bg-orange-100/90 dark:hover:bg-orange-500/15 text-stone-500 dark:text-stone-400 hover:text-orange-600 dark:hover:text-orange-300 transition"
            title={theme === 'light' ? '切换到暗色模式' : '切换到明亮模式'}
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
          </button>
          <button
            onClick={() => bridge.setClickThrough(!state.click_through)}
            className={`p-1.5 rounded-lg transition ${
              state.click_through
                ? 'bg-orange-500/20 text-orange-700 dark:text-orange-300'
                : 'hover:bg-orange-100/90 dark:hover:bg-orange-500/15 text-stone-500 dark:text-stone-400'
            }`}
            title="切换鼠标穿透（游戏防误触，可从托盘关闭）"
          >
            <MousePointerClick className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => bridge.openDashboard()}
            className="p-1.5 rounded-lg hover:bg-orange-100/90 dark:hover:bg-orange-500/15 text-stone-500 dark:text-stone-400 hover:text-orange-700 dark:hover:text-orange-200"
            title="打开 Web 每日统计看板"
          >
            <BarChart3 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              setDraftConfig({ ...state.config })
              setServerStatus(null)
              setShowSettings((v) => !v)
            }}
            className={`p-1.5 rounded-lg transition ${
              showSettings
                ? 'bg-orange-500/20 dark:bg-orange-500/20 text-orange-700 dark:text-orange-300'
                : 'hover:bg-orange-100/90 dark:hover:bg-orange-500/15 text-stone-500 dark:text-stone-400'
            }`}
            title="设置"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleToggleCompact(true)}
            className="p-1.5 rounded-lg hover:bg-orange-100/90 dark:hover:bg-orange-500/15 text-stone-500 dark:text-stone-400 hover:text-orange-700 dark:hover:text-orange-200"
            title="折叠为迷你胶囊"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Notice Banner */}
      {state.notice && (
        <div className="px-3 py-1.5 bg-orange-100/90 dark:bg-orange-500/15 border-b border-orange-200 dark:border-orange-500/25 text-[11px] text-orange-900 dark:text-orange-200 flex items-center justify-between gap-2">
          <span className="truncate">{state.notice}</span>
          <button
            onClick={() => bridge.clearNotice()}
            className="text-orange-700 dark:text-orange-300 hover:text-stone-900 dark:hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      {showSettings && draftConfig ? (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
          <div className="font-semibold text-stone-800 dark:text-orange-100">客户端设置</div>
          <label className="block space-y-1">
            <span className="text-stone-500 dark:text-stone-400">本机名称</span>
            <input
              className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1C1917] border border-orange-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-orange-500 dark:focus:border-orange-400 focus:ring-2 focus:ring-orange-500/15"
              value={draftConfig.device_name}
              onChange={(e) => setDraftConfig({ ...draftConfig, device_name: e.target.value })}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-stone-500 dark:text-stone-400">服务器地址</span>
            <input
              className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1C1917] border border-orange-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 font-mono text-[11px] focus:outline-none focus:border-orange-500 dark:focus:border-orange-400 focus:ring-2 focus:ring-orange-500/15"
              value={draftConfig.server_url}
              onChange={(e) => {
                setDraftConfig({ ...draftConfig, server_url: e.target.value })
                setServerStatus(null)
              }}
              placeholder="http://192.168.1.100:9003"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-stone-500 dark:text-stone-400">API Token（可选）</span>
            <input
              type="password"
              className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1C1917] border border-orange-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 font-mono text-[11px] focus:outline-none focus:border-orange-500 dark:focus:border-orange-400 focus:ring-2 focus:ring-orange-500/15"
              value={draftConfig.api_token}
              onChange={(e) => {
                setDraftConfig({ ...draftConfig, api_token: e.target.value })
                setServerStatus(null)
              }}
            />
          </label>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={handleCheckServer}
              disabled={checkingServer}
              className="w-full py-1.5 px-3 rounded-lg border border-orange-300 dark:border-orange-500/35 bg-orange-50 hover:bg-orange-100 dark:bg-orange-500/10 dark:hover:bg-orange-500/20 text-orange-700 dark:text-orange-300 text-xs font-medium flex items-center justify-center gap-1.5 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingServer ? 'animate-spin' : ''}`} />
              {checkingServer ? '正在检测服务器状态...' : '检测服务器状态'}
            </button>
            {serverStatus && (
              <div
                className={`px-2.5 py-1.5 rounded-lg text-[11px] border ${
                  serverStatus.ok
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : serverStatus.reachable
                      ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300'
                      : 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
                }`}
              >
                {serverStatus.message}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-stone-600 dark:text-stone-300">默认事件类型</span>
            <div className="flex gap-1 p-0.5 rounded-lg bg-orange-100/70 dark:bg-[#1C1917] border border-orange-200/70 dark:border-stone-800">
              {(['STUDY', 'GAME'] as Phase[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setDraftConfig({ ...draftConfig, default_phase: p })}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition ${
                    draftConfig.default_phase === p
                      ? 'bg-white text-orange-600 shadow-sm dark:bg-orange-500/20 dark:text-orange-200 dark:ring-1 dark:ring-orange-500/40'
                      : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  {p === 'STUDY' ? '学习' : '游戏'}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-stone-600 dark:text-stone-300">开机自动启动</span>
            <button
              type="button"
              role="switch"
              aria-checked={draftConfig.auto_start}
              onClick={() => setDraftConfig({ ...draftConfig, auto_start: !draftConfig.auto_start })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ${
                draftConfig.auto_start
                  ? 'bg-orange-500 dark:bg-orange-600'
                  : 'bg-stone-300 dark:bg-stone-700'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                  draftConfig.auto_start ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
          <div className="p-2 rounded-lg bg-orange-50/90 dark:bg-[#1C1917] border border-orange-200/70 dark:border-stone-800 text-[11px] text-stone-600 dark:text-stone-400 space-y-0.5">
            <div>
              作息分界点：{String(draftConfig.cutoff_hour).padStart(2, '0')}:
              {String(draftConfig.cutoff_minute).padStart(2, '0')}（严格一刀切，可在 Web 看板修改）
            </div>
            <div>防挂机自动暂停：{draftConfig.idle_timeout_minutes} 分钟无键鼠手柄且无音视频</div>
          </div>
          <div className="flex gap-2 pt-1">
            <button
              onClick={handleSaveSettings}
              disabled={busy}
              className="flex-1 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 dark:bg-orange-600 dark:hover:bg-orange-500 text-white font-medium shadow-sm transition"
            >
              保存设置
            </button>
            <button
              onClick={() => setShowSettings(false)}
              className="px-3.5 py-2 rounded-xl bg-orange-100/80 hover:bg-orange-200/80 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 transition"
            >
              取消
            </button>
          </div>
        </div>
      ) : !activeEvent ? (
        /* STATE 1: STANDBY */
        <div className="flex-1 p-3.5 flex flex-col justify-between gap-3 overflow-y-auto">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-orange-100/70 dark:bg-[#1C1917] border border-orange-200/70 dark:border-stone-800">
              <button
                onClick={() => setPhase('STUDY')}
                className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  phase === 'STUDY' || isOffline
                    ? 'bg-white text-orange-600 shadow-sm ring-1 ring-orange-200/80 dark:bg-orange-500/20 dark:text-orange-200 dark:ring-orange-500/40'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" /> 学习
              </button>
              <button
                onClick={() => !isOffline && setPhase('GAME')}
                disabled={isOffline}
                className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  !isOffline && phase === 'GAME'
                    ? 'bg-white text-orange-600 shadow-sm ring-1 ring-orange-200/80 dark:bg-orange-500/20 dark:text-orange-200 dark:ring-orange-500/40'
                    : isOffline
                      ? 'text-stone-400 dark:text-stone-600 cursor-not-allowed'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
                title={isOffline ? '外出离线模式仅记录学习时长' : '开始游戏计时'}
              >
                <Gamepad2 className="w-3.5 h-3.5" /> 游戏
              </button>
            </div>

            <div className="space-y-1.5">
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleStartNew()}
                placeholder={
                  isOffline || phase === 'STUDY'
                    ? '输入学习事件（如 Go 并发、算法题）...'
                    : '输入游戏名称（如 CS2、黑神话）...'
                }
                className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#1C1917] border border-orange-200 dark:border-stone-700 text-sm text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:border-orange-500 dark:focus:border-orange-400 focus:ring-2 focus:ring-orange-500/15"
              />
              {recentChips.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {recentChips.slice(0, 6).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTitleInput(t)}
                      className="px-2 py-0.5 rounded-md text-[11px] bg-orange-100/70 hover:bg-orange-200/80 dark:bg-stone-800/90 dark:hover:bg-orange-500/20 text-stone-700 dark:text-orange-100/90 border border-orange-200/70 dark:border-stone-700/80 transition"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            onClick={handleStartNew}
            disabled={busy}
            className="w-full py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm bg-orange-500 hover:bg-orange-600 dark:bg-orange-600 dark:hover:bg-orange-500 text-white"
          >
            <Play className="w-4 h-4 fill-current" />
            {isOffline ? '开始离线学习（记为成功）' : phase === 'STUDY' ? '开始学习计时' : '开始游戏计时'}
          </button>
        </div>
      ) : (
        /* STATE 2: ACTIVE OR PAUSED_RELAY EVENT */
        <div className="flex-1 p-3.5 flex flex-col justify-between gap-2.5 overflow-y-auto">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-stone-700 dark:text-stone-200 truncate">
                {activeEvent.game_title && `🎮 ${activeEvent.game_title}`}
                {activeEvent.game_title && activeEvent.study_title && '  ⇄  '}
                {activeEvent.study_title && `📖 ${activeEvent.study_title}`}
              </span>
              {isCompliantNow ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                  已达标 ✅
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300 shrink-0">
                  差 {formatHMS(remainingStudyNeeded)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div
                className={`p-2.5 rounded-xl border transition ${
                  activeSeg?.phase === 'GAME'
                    ? 'bg-orange-50 dark:bg-orange-500/15 border-orange-400 dark:border-orange-500/60 shadow-sm'
                    : 'bg-white dark:bg-[#1C1917] border-orange-200/70 dark:border-stone-800'
                }`}
              >
                <div className="text-[10px] text-orange-700 dark:text-orange-300 flex items-center gap-1">
                  <Gamepad2 className="w-3 h-3" /> 游戏时长
                </div>
                <div className="font-mono text-lg font-bold tabular-nums text-stone-900 dark:text-white mt-0.5">
                  {formatHMS(liveTimers.gameSec)}
                </div>
              </div>
              <div
                className={`p-2.5 rounded-xl border transition ${
                  activeSeg?.phase === 'STUDY'
                    ? 'bg-orange-50 dark:bg-orange-500/15 border-orange-400 dark:border-orange-500/60 shadow-sm'
                    : 'bg-white dark:bg-[#1C1917] border-orange-200/70 dark:border-stone-800'
                }`}
              >
                <div className="text-[10px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <BookOpen className="w-3 h-3" /> 学习时长
                </div>
                <div className="font-mono text-lg font-bold tabular-nums text-stone-900 dark:text-white mt-0.5">
                  {formatHMS(liveTimers.studySec)}
                </div>
              </div>
            </div>

            {activeSeg && !state.is_owned_by_me && (
              <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-orange-500/15 border border-amber-300/80 dark:border-orange-500/30 text-[11px] text-amber-800 dark:text-orange-200 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>当前正由「{activeOwnerName}」计时，点击下方按钮可手动接管互斥锁</span>
              </div>
            )}

            {(!activeSeg || !state.is_owned_by_me || !activeEvent.study_title || !activeEvent.game_title) && (
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="接力/切换时可补充学习或游戏名称..."
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1C1917] border border-orange-200 dark:border-stone-700 text-xs text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:border-orange-500 dark:focus:border-orange-400"
              />
            )}
          </div>

          <div className="space-y-1.5">
            {state.is_owned_by_me && activeSeg ? (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={handlePause}
                  disabled={busy}
                  className="py-2 rounded-xl bg-orange-100/90 hover:bg-orange-200/80 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-100 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                >
                  <Pause className="w-3.5 h-3.5" /> 暂停 / 待接力
                </button>
                {!isOffline ? (
                  <button
                    onClick={() => handleRelay(activeSeg.phase === 'GAME' ? 'STUDY' : 'GAME')}
                    disabled={busy}
                    className="py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 bg-orange-500 hover:bg-orange-600 dark:bg-orange-600 dark:hover:bg-orange-500 text-white transition"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    {activeSeg.phase === 'GAME' ? '转学习补齐' : '转游戏'}
                  </button>
                ) : (
                  <div className="py-2 rounded-xl bg-orange-50 dark:bg-[#1C1917] text-stone-500 text-[11px] flex items-center justify-center">
                    离线纯学习中
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => handleRelay('STUDY')}
                  disabled={busy}
                  className="py-2 rounded-xl bg-orange-500 hover:bg-orange-600 dark:bg-orange-600 dark:hover:bg-orange-500 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  {activeSeg ? '接管并学习' : '继续 / 接力学习'}
                </button>
                <button
                  onClick={() => !isOffline && handleRelay('GAME')}
                  disabled={busy || isOffline}
                  className={`py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                    isOffline
                      ? 'bg-orange-50 dark:bg-[#1C1917] text-stone-400 dark:text-stone-600 cursor-not-allowed'
                      : 'bg-orange-100/90 hover:bg-orange-200/80 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-100'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                  {activeSeg ? '接管并游戏' : '继续 / 接力游戏'}
                </button>
              </div>
            )}

            <button
              onClick={handleFinish}
              disabled={busy}
              className={`w-full py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition ${
                isCompliantNow
                  ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isCompliantNow ? '完结事件（记为成功 ✅）' : '完结事件（未达标将记为失败 ❌）'}
            </button>
          </div>
        </div>
      )}

      {/* Bottom Status Bar */}
      <div className="px-3.5 py-2 border-t border-orange-200/70 dark:border-orange-500/15 bg-gradient-to-r from-orange-50/80 to-amber-50/50 dark:from-[#1C1815] dark:to-[#181411] flex items-center justify-between text-[11px] text-stone-600 dark:text-stone-400">
        <div className="flex items-center gap-2">
          <span title="本机后台静默记录的开机活跃总时长">
            🖥️ 本机活跃{' '}
            <strong className="text-stone-900 dark:text-orange-100 font-mono">
              {formatHM(state.today_bg_active_sec)}
            </strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-emerald-600 dark:text-emerald-400 font-mono">✅ {successCount}</span>
          <span className="text-rose-600 dark:text-rose-400 font-mono">❌ {failedCount}</span>
          {state.pending_sync_count > 0 && (
            <button
              onClick={() => bridge.forceSyncNow()}
              className="inline-flex items-center gap-0.5 text-orange-600 dark:text-orange-300 hover:text-orange-700 dark:hover:text-orange-200"
              title="待同步的离线记录，回家联网自动上传"
            >
              <RefreshCw className="w-3 h-3" /> {state.pending_sync_count}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
