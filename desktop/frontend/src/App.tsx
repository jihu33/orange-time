import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { bridge, type UpdateInfo } from './api/bridge'
import { ActiveEventView } from './components/ActiveEventView'
import { CompactCapsule } from './components/CompactCapsule'
import { HeaderBar } from './components/HeaderBar'
import { OnboardingView } from './components/OnboardingView'
import { SettingsPanel } from './components/SettingsPanel'
import { StandbyView } from './components/StandbyView'
import { UpdatePrompt } from './components/UpdatePrompt'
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
  const [titleInput, setTitleInput] = useState('')
  const [compact, setCompact] = useState(false)
  const [isMorphing, setIsMorphing] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [busy, setBusy] = useState(false)
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(null)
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
    bridge.getAvailableUpdate().then((info) => {
      if (mounted && info) setAvailableUpdate(info)
    })
    const unsubUpdate = bridge.subscribeUpdateAvailable((info) => {
      if (mounted) setAvailableUpdate(info)
    })
    return () => {
      mounted = false
      unsub()
      unsubUpdate()
      if (morphTimerRef.current !== null) {
        window.clearTimeout(morphTimerRef.current)
      }
    }
  }, [])

  const activeEvent = state?.active_event ?? null
  const activeSeg = state?.active_segment ?? null
  const highPrecisionStopwatch = Boolean(
    !showSettings && activeSeg && !activeSeg.end_at && activeSeg.phase === 'GAME',
  )

  const liveTimers = useLiveTimers(
    activeEvent,
    activeSeg,
    state?.server_time_offset_ms ?? 0,
    highPrecisionStopwatch,
  )

  useEffect(() => {
    if (!activeEvent) {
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

  useEffect(() => {
    if (!activeEvent || !activeSeg || activeSeg.end_at || activeSeg.phase !== 'STUDY') return
    if (liveTimers.studySec < activeTargetSec) return
    const key = `${activeEvent.id}:${activeTargetSec}`
    if (lastChimedKeyRef.current === key) return
    lastChimedKeyRef.current = key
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
        连接中...
      </div>
    )
  }

  if (state.config.onboarding_completed === false) {
    return (
      <OnboardingView
        defaultAutoStart={state.config.auto_start ?? true}
        onComplete={async (autoStart, allowLAN, port) => {
          await bridge.completeOnboarding(autoStart, allowLAN, port)
          const next = await bridge.getViewState()
          setState(next)
        }}
      />
    )
  }

  const isOffline = state.offline_study_only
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
  }

  function handleStartNew() {
    const targetPhase: Phase = isOffline ? 'STUDY' : phase
    const trimmed = titleInput.trim() || (targetPhase === 'GAME' ? '游戏' : '学习')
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

    if (finalPhase === 'STUDY' && liveTimers.gameSec > liveTimers.studySec) {
      const debtTarget = Math.max(liveTimers.gameSec, liveTimers.studySec + 60)
      setEventStudyTarget(activeEvent.id, debtTarget)
      setActiveTargetSec(debtTarget)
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
        isMorphing={isMorphing}
        onExpand={() => handleToggleCompact(false)}
      />
    )
  }

  return (
    <div
      className={`relative h-full w-full flex flex-col bg-base rounded-2xl border border-line shadow-2xl overflow-hidden text-ink transition-all duration-150 ease-out ${
        isMorphing ? 'opacity-0 scale-95' : 'animate-widget-enter'
      }`}
    >
      <HeaderBar
        connected={state.connected}
        todayDate={state.today_date}
        pendingSyncCount={state.pending_sync_count}
        theme={theme}
        clickThrough={state.click_through}
        showSettings={showSettings}
        onForceSync={() => bridge.forceSyncNow()}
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
            isCompliantNow={isCompliantNow}
            isOwnedByMe={state.is_owned_by_me}
            activeOwnerName={activeOwnerName}
            isOffline={isOffline}
            theme={theme}
            muted={muted}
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

      {availableUpdate && (
        <UpdatePrompt
          info={availableUpdate}
          onDismiss={() => {
            setAvailableUpdate(null)
            void bridge.dismissUpdate()
          }}
        />
      )}
    </div>
  )
}
