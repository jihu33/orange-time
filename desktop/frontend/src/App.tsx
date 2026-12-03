import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { formatHMCompact } from '../../../shared/ui/format'
import { bridge } from './api/bridge'
import { ActiveEventView } from './components/ActiveEventView'
import { CompactCapsule } from './components/CompactCapsule'
import { HeaderBar } from './components/HeaderBar'
import { SettingsPanel } from './components/SettingsPanel'
import { StandbyView } from './components/StandbyView'
import { useLiveTimers } from './hooks/useLiveTimers'
import { useTheme } from './hooks/useTheme'
import type { ClientConfig, Phase, ViewState } from './types'

export default function App() {
  const { theme, toggleTheme } = useTheme()
  const [state, setState] = useState<ViewState | null>(null)
  const [phase, setPhase] = useState<Phase>('STUDY')
  const [titleInput, setTitleInput] = useState('')
  const [compact, setCompact] = useState(false)
  const [isMorphing, setIsMorphing] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [busy, setBusy] = useState(false)
  const morphTimerRef = useRef<number | null>(null)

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
    return () => {
      mounted = false
      unsub()
      if (morphTimerRef.current !== null) {
        window.clearTimeout(morphTimerRef.current)
      }
    }
  }, [])

  const liveTimers = useLiveTimers(
    state?.active_event ?? null,
    state?.active_segment ?? null,
    state?.server_time_offset_ms ?? 0,
  )

  const handleToggleCompact = useCallback(
    (nextCompact: boolean) => {
      if (isMorphing) return
      setIsMorphing(true)
      const delay = nextCompact ? 130 : 110
      morphTimerRef.current = window.setTimeout(async () => {
        try {
          if (nextCompact) {
            setCompact(true)
            await bridge.setCompactMode(true)
          } else {
            await bridge.setCompactMode(false)
            setCompact(false)
          }
        } finally {
          setIsMorphing(false)
          morphTimerRef.current = null
        }
      }, delay)
    },
    [isMorphing],
  )

  if (!state) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-base rounded-2xl border border-line text-xs text-ink-secondary">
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
  const recentChips = (isOffline || phase === 'STUDY' ? state.recent_studies : state.recent_games) || []

  async function runAction(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  function handleStartNew() {
    const targetPhase: Phase = isOffline ? 'STUDY' : phase
    const trimmed = titleInput.trim() || (targetPhase === 'GAME' ? '游戏时间' : '专注学习')
    runAction(async () => {
      await bridge.startEvent(
        targetPhase,
        targetPhase === 'GAME' ? trimmed : '',
        targetPhase === 'STUDY' ? trimmed : '',
      )
      setTitleInput('')
    })
  }

  function handleRelay(targetPhase: Phase) {
    if (!activeEvent) return
    const finalPhase: Phase = isOffline ? 'STUDY' : targetPhase
    const trimmed = titleInput.trim()
    runAction(async () => {
      await bridge.relayEvent(
        activeEvent.id,
        finalPhase,
        finalPhase === 'GAME' ? trimmed : '',
        finalPhase === 'STUDY' ? trimmed : '',
      )
      setTitleInput('')
    })
  }

  async function handleSaveSettings(cfg: ClientConfig) {
    await runAction(async () => {
      await bridge.updateConfig(cfg)
      setShowSettings(false)
    })
  }

  if (compact) {
    return (
      <CompactCapsule
        activeEvent={activeEvent}
        activeSegment={activeSeg}
        liveTimers={liveTimers}
        remainingStudyNeeded={remainingStudyNeeded}
        isOffline={isOffline}
        isMorphing={isMorphing}
        onExpand={() => handleToggleCompact(false)}
      />
    )
  }

  return (
    <div
      className={`h-full w-full flex flex-col bg-base rounded-2xl border border-line shadow-2xl overflow-hidden text-ink transition-all duration-150 ease-out ${
        isMorphing ? 'opacity-0 scale-95' : 'animate-widget-enter'
      }`}
    >
      <HeaderBar
        connected={state.connected}
        todayDate={state.today_date}
        theme={theme}
        clickThrough={state.click_through}
        showSettings={showSettings}
        onToggleTheme={toggleTheme}
        onToggleClickThrough={() => bridge.setClickThrough(!state.click_through)}
        onOpenDashboard={() => bridge.openDashboard()}
        onToggleSettings={() => setShowSettings((v) => !v)}
        onCollapse={() => handleToggleCompact(true)}
      />

      {state.notice && (
        <div className="ot-slide-down px-3 py-1.5 bg-brand-soft border-b border-brand-border text-[11px] text-brand-text flex items-center justify-between gap-2">
          <span className="truncate">{state.notice}</span>
          <button onClick={() => bridge.clearNotice()} className="hover:opacity-75 shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div
        key={showSettings ? 'settings' : !activeEvent ? 'standby' : 'active'}
        className="flex-1 flex flex-col min-h-0 ot-view-enter"
      >
        {showSettings ? (
          <SettingsPanel
            initialConfig={state.config}
            busy={busy}
            onSave={handleSaveSettings}
            onCancel={() => setShowSettings(false)}
          />
        ) : !activeEvent ? (
          <StandbyView
            phase={phase}
            isOffline={isOffline}
            titleInput={titleInput}
            recentChips={recentChips}
            busy={busy}
            onSelectPhase={setPhase}
            onChangeTitle={setTitleInput}
            onStart={handleStartNew}
          />
        ) : (
          <ActiveEventView
            activeEvent={activeEvent}
            activeSegment={activeSeg}
            liveTimers={liveTimers}
            remainingStudyNeeded={remainingStudyNeeded}
            isCompliantNow={isCompliantNow}
            isOwnedByMe={state.is_owned_by_me}
            activeOwnerName={activeOwnerName}
            isOffline={isOffline}
            titleInput={titleInput}
            busy={busy}
            onChangeTitle={setTitleInput}
            onPause={() => runAction(() => bridge.pauseEvent())}
            onRelay={handleRelay}
            onFinish={() => runAction(() => bridge.finishEvent())}
          />
        )}
      </div>

      <div className="px-3.5 py-2 border-t border-line bg-subtle flex items-center justify-between text-[11px] text-ink-secondary">
        <span title="本机后台静默记录的开机活跃总时长">
          🖥️ 本机活跃 <strong className="text-ink font-mono">{formatHMCompact(state.today_bg_active_sec)}</strong>
        </span>
        <div className="flex items-center gap-2">
          <span className="text-success-text font-mono">✅ {successCount}</span>
          <span className="text-danger-text font-mono">❌ {failedCount}</span>
          {state.pending_sync_count > 0 && (
            <button
              onClick={() => bridge.forceSyncNow()}
              className="inline-flex items-center gap-0.5 text-brand-text hover:opacity-80"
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
