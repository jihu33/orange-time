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
import { getTimerMuted, playTimerChime, setTimerMuted } from './utils/chime'
import {
  getSavedStudyMinutes,
  resolveEventStudyTarget,
  saveStudyMinutes,
  setEventStudyTarget,
} from './utils/studyTarget'

export default function App() {
  const { theme, toggleTheme } = useTheme()
  const [state, setState] = useState<ViewState | null>(null)
  const [phase, setPhase] = useState<Phase>('STUDY')
  const [studyMinutes, setStudyMinutes] = useState<number>(() => getSavedStudyMinutes())
  const [activeTargetSec, setActiveTargetSec] = useState<number>(() => getSavedStudyMinutes() * 60)
  const [muted, setMuted] = useState<boolean>(() => getTimerMuted())
  const [overtimeAlertVisible, setOvertimeAlertVisible] = useState(false)
  const [titleInput, setTitleInput] = useState('')
  const [compact, setCompact] = useState(false)
  const [isMorphing, setIsMorphing] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [busy, setBusy] = useState(false)
  const morphTimerRef = useRef<number | null>(null)
  const pendingStartTargetSecRef = useRef<number | null>(null)
  const lastChimedKeyRef = useRef<string | null>(null)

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

  const activeEvent = state?.active_event ?? null
  const activeSeg = state?.active_segment ?? null
  const highPrecisionStopwatch = Boolean(
    !compact && !showSettings && activeSeg && !activeSeg.end_at && activeSeg.phase === 'GAME',
  )

  const liveTimers = useLiveTimers(
    activeEvent,
    activeSeg,
    state?.server_time_offset_ms ?? 0,
    highPrecisionStopwatch,
  )

  // Resolve or bind the study countdown target whenever activeEvent changes
  useEffect(() => {
    if (!activeEvent) {
      setOvertimeAlertVisible(false)
      lastChimedKeyRef.current = null
      return
    }
    if (pendingStartTargetSecRef.current !== null) {
      const target = pendingStartTargetSecRef.current
      pendingStartTargetSecRef.current = null
      setEventStudyTarget(activeEvent.id, target)
      setActiveTargetSec(target)
      return
    }
    const resolved = resolveEventStudyTarget(activeEvent.id, activeEvent.total_game_sec, studyMinutes)
    setActiveTargetSec(resolved)
  }, [activeEvent?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Trigger iPhone-style chime once when Study Timer crosses 00:00
  useEffect(() => {
    if (!activeEvent || !activeSeg || activeSeg.end_at || activeSeg.phase !== 'STUDY') return
    if (liveTimers.studySec < activeTargetSec) return
    const key = `${activeEvent.id}:${activeTargetSec}`
    if (lastChimedKeyRef.current === key) return
    lastChimedKeyRef.current = key
    setOvertimeAlertVisible(true)
    playTimerChime()
  }, [activeEvent?.id, activeSeg?.id, activeSeg?.phase, activeSeg?.end_at, liveTimers.studySec, activeTargetSec])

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

  function handleChangeStudyMinutes(mins: number) {
    setStudyMinutes(mins)
    saveStudyMinutes(mins)
  }

  function handleToggleMute() {
    setMuted((prev) => {
      const next = !prev
      setTimerMuted(next)
      return next
    })
  }

  function handleOverrideStudyMinutes(mins: number) {
    if (!activeEvent) return
    const nextTarget = liveTimers.studySec + mins * 60
    setEventStudyTarget(activeEvent.id, nextTarget)
    setActiveTargetSec(nextTarget)
    setOvertimeAlertVisible(false)
  }

  function handleStartNew() {
    const targetPhase: Phase = isOffline ? 'STUDY' : phase
    const trimmed = titleInput.trim() || (targetPhase === 'GAME' ? '游戏时间' : '专注学习')
    if (targetPhase === 'STUDY') {
      pendingStartTargetSecRef.current = studyMinutes * 60
    } else {
      pendingStartTargetSecRef.current = null
    }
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

    // When switching from Game Stopwatch to Study Timer, default target to the exact Game debt
    if (finalPhase === 'STUDY' && liveTimers.gameSec > liveTimers.studySec) {
      const debtTarget = Math.max(liveTimers.gameSec, liveTimers.studySec + 60)
      setEventStudyTarget(activeEvent.id, debtTarget)
      setActiveTargetSec(debtTarget)
      setOvertimeAlertVisible(false)
    }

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
        studyTargetSec={activeTargetSec}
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
            studyMinutes={studyMinutes}
            busy={busy}
            onSelectPhase={setPhase}
            onChangeStudyMinutes={handleChangeStudyMinutes}
            onChangeTitle={setTitleInput}
            onStart={handleStartNew}
          />
        ) : (
          <ActiveEventView
            activeEvent={activeEvent}
            activeSegment={activeSeg}
            liveTimers={liveTimers}
            studyTargetSec={activeTargetSec}
            remainingStudyNeeded={remainingStudyNeeded}
            isCompliantNow={isCompliantNow}
            isOwnedByMe={state.is_owned_by_me}
            activeOwnerName={activeOwnerName}
            isOffline={isOffline}
            theme={theme}
            muted={muted}
            overtimeAlertVisible={overtimeAlertVisible}
            titleInput={titleInput}
            busy={busy}
            onToggleMute={handleToggleMute}
            onOverrideStudyMinutes={handleOverrideStudyMinutes}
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
