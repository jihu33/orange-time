import { CountdownCircleTimer } from 'react-countdown-circle-timer'
import {
  AlertTriangle,
  CheckCircle2,
  Gamepad2,
  Pause,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { Theme } from '../../../../shared/ui/theme'
import { formatStopwatch, type LiveTimers } from '../hooks/useLiveTimers'
import type { EventSegment, Phase, TimeEvent } from '../types'
import { STUDY_PRESET_MINUTES } from '../utils/studyTarget'

interface ActiveEventViewProps {
  activeEvent: TimeEvent
  activeSegment: EventSegment | null
  liveTimers: LiveTimers
  studyTargetSec: number
  isCompliantNow: boolean
  isOwnedByMe: boolean
  activeOwnerName: string
  isOffline: boolean
  theme: Theme
  muted: boolean
  titleInput: string
  busy: boolean
  onToggleMute: () => void
  onOverrideStudyMinutes: (minutes: number) => void
  onChangeTitle: (v: string) => void
  onPause: () => void
  onRelay: (phase: Phase) => void
  onFinish: () => void
}

function formatTimerClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rem = s % 60
  const pad2 = (n: number) => String(n).padStart(2, '0')
  if (h > 0) return `${h}:${pad2(m)}:${pad2(rem)}`
  return `${pad2(m)}:${pad2(rem)}`
}

export function ActiveEventView({
  activeEvent,
  activeSegment,
  liveTimers,
  studyTargetSec,
  isCompliantNow,
  isOwnedByMe,
  activeOwnerName,
  isOffline,
  theme,
  muted,
  titleInput,
  busy,
  onToggleMute,
  onOverrideStudyMinutes,
  onChangeTitle,
  onPause,
  onRelay,
  onFinish,
}: ActiveEventViewProps) {
  const isRunning = Boolean(activeSegment && !activeSegment.end_at)
  const showStopwatch =
    activeSegment?.phase === 'GAME' ||
    (!activeSegment && activeEvent.total_game_sec > 0 && activeEvent.total_study_sec === 0)

  const remainingCountdownSec = Math.max(0, studyTargetSec - liveTimers.studySec)
  const overtimeSec = Math.max(0, liveTimers.studySec - studyTargetSec)
  const isOvertime = liveTimers.studySec >= studyTargetSec
  const isStudyPlaying = Boolean(isOwnedByMe && isRunning && activeSegment?.phase === 'STUDY' && !isOvertime)
  const trailColor = theme === 'dark' ? '#2A2520' : '#EFE7DD'

  return (
    <div className="flex-1 p-3.5 flex flex-col justify-between gap-2.5 overflow-y-auto">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-ink truncate">
            {activeEvent.game_title && `🎮 ${activeEvent.game_title}`}
            {activeEvent.game_title && activeEvent.study_title && '  ⇄  '}
            {activeEvent.study_title && `📖 ${activeEvent.study_title}`}
          </span>
          {!showStopwatch && (
            <button
              type="button"
              onClick={onToggleMute}
              className="ot-icon-btn p-1 rounded-md shrink-0"
              title={muted ? '开启提示音' : '静音'}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 text-ink-muted" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {showStopwatch ? (
          <div className="ot-card rounded-2xl px-4 py-9 flex flex-col items-center justify-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-brand-text">
              <Gamepad2 className="w-4 h-4" />
              {isRunning && activeSegment?.phase === 'GAME' && (
                <span className="w-1.5 h-1.5 rounded-full bg-current ot-live-dot" />
              )}
            </div>
            <div className="font-mono text-[42px] leading-none font-light tracking-tight tabular-nums text-ink">
              {formatStopwatch(liveTimers.gameMs)}
            </div>
          </div>
        ) : (
          <div className="ot-card rounded-2xl p-3.5 flex flex-col items-center space-y-3">
            <div className="relative flex items-center justify-center">
              <CountdownCircleTimer
                key={`${activeEvent.id}-${studyTargetSec}-${activeSegment?.id ?? 'paused'}-${isOvertime ? 'ot' : 'cd'}`}
                isPlaying={isStudyPlaying}
                duration={isOvertime ? 1 : Math.max(1, studyTargetSec)}
                initialRemainingTime={isOvertime ? 1 : remainingCountdownSec}
                size={180}
                strokeWidth={7}
                trailColor={trailColor}
                strokeLinecap="round"
                colors={isOvertime ? ['#16A34A', '#16A34A'] : ['#F97316', '#EA580C', '#16A34A']}
                colorsTime={
                  isOvertime
                    ? [1, 0]
                    : [Math.max(2, studyTargetSec), Math.max(1, Math.round(studyTargetSec * 0.25)), 0]
                }
              >
                {() => (
                  <div className="flex flex-col items-center text-center px-2">
                    <div
                      className={`inline-flex items-center gap-1 ${
                        isOvertime ? 'text-success-text' : 'text-brand-text'
                      }`}
                    >
                      <Timer className="w-3.5 h-3.5" />
                      {isRunning && activeSegment?.phase === 'STUDY' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-current ot-live-dot" />
                      )}
                    </div>
                    <div
                      className={`font-mono text-[34px] leading-tight font-light tracking-tight tabular-nums mt-1 ${
                        isOvertime ? 'text-success-text font-medium' : 'text-ink'
                      }`}
                    >
                      {isOvertime ? `+${formatTimerClock(overtimeSec)}` : formatTimerClock(remainingCountdownSec)}
                    </div>
                  </div>
                )}
              </CountdownCircleTimer>
            </div>

            <div className="w-full grid grid-cols-4 gap-1">
              {STUDY_PRESET_MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onOverrideStudyMinutes(m)}
                  className="ot-btn-secondary py-1 rounded-lg text-[11px] font-mono font-medium"
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSegment && !isOwnedByMe && (
          <div className="px-2.5 py-1.5 rounded-lg bg-warning-soft border border-warning-border text-[11px] text-warning-text flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>「{activeOwnerName}」计时中</span>
          </div>
        )}

        {(!activeSegment || !isOwnedByMe || !activeEvent.study_title || !activeEvent.game_title) && (
          <input
            type="text"
            value={titleInput}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="补充名称"
            className="ot-input px-2.5 py-1.5 rounded-lg text-xs"
          />
        )}
      </div>

      <div className="space-y-1.5">
        {isOwnedByMe && activeSegment ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onPause}
              disabled={busy}
              className="ot-btn-secondary py-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Pause className="w-3.5 h-3.5" /> 暂停
            </button>
            {!isOffline ? (
              <button
                onClick={() => onRelay(activeSegment.phase === 'GAME' ? 'STUDY' : 'GAME')}
                disabled={busy}
                className="ot-btn-primary py-2.5 rounded-full text-xs flex items-center justify-center gap-1.5 shadow-sm"
              >
                {activeSegment.phase === 'GAME' ? (
                  <>
                    <Timer className="w-3.5 h-3.5" /> 转学习
                  </>
                ) : (
                  <>
                    <Gamepad2 className="w-3.5 h-3.5" /> 转游戏
                  </>
                )}
              </button>
            ) : (
              <div className="py-2.5 rounded-full bg-subtle text-ink-muted text-[11px] flex items-center justify-center">
                离线
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onRelay('STUDY')}
              disabled={busy}
              className="ot-btn-primary py-2.5 rounded-full text-xs flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Timer className="w-3.5 h-3.5" />
              {activeSegment ? '接管学习' : '学习'}
            </button>
            <button
              onClick={() => !isOffline && onRelay('GAME')}
              disabled={busy || isOffline}
              className={`py-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 ${
                isOffline ? 'bg-subtle text-ink-muted cursor-not-allowed' : 'ot-btn-secondary'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              {activeSegment ? '接管游戏' : '游戏'}
            </button>
          </div>
        )}

        <button
          onClick={onFinish}
          disabled={busy}
          className={`w-full py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition ${
            isCompliantNow
              ? 'bg-success-soft hover:opacity-90 border-success-border text-success-text'
              : 'bg-danger-soft hover:opacity-90 border-danger-border text-danger-text'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          完结
        </button>
      </div>
    </div>
  )
}
