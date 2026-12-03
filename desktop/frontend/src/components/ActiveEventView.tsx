import { CountdownCircleTimer } from 'react-countdown-circle-timer'
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Gamepad2,
  Pause,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { formatHMS } from '../../../../shared/ui/format'
import type { Theme } from '../../../../shared/ui/theme'
import { formatStopwatch, type LiveTimers } from '../hooks/useLiveTimers'
import type { EventSegment, Phase, TimeEvent } from '../types'
import { STUDY_PRESET_MINUTES } from '../utils/studyTarget'

interface ActiveEventViewProps {
  activeEvent: TimeEvent
  activeSegment: EventSegment | null
  liveTimers: LiveTimers
  studyTargetSec: number
  remainingStudyNeeded: number
  isCompliantNow: boolean
  isOwnedByMe: boolean
  activeOwnerName: string
  isOffline: boolean
  theme: Theme
  muted: boolean
  overtimeAlertVisible: boolean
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
  remainingStudyNeeded,
  isCompliantNow,
  isOwnedByMe,
  activeOwnerName,
  isOffline,
  theme,
  muted,
  overtimeAlertVisible,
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
          <div className="flex items-center gap-1.5 shrink-0">
            {!showStopwatch && (
              <button
                type="button"
                onClick={onToggleMute}
                className="ot-icon-btn p-1 rounded-md"
                title={muted ? '倒计时提醒已静音（点击开启提示音）' : '倒计时到点响铃（点击静音）'}
              >
                {muted ? <VolumeX className="w-3.5 h-3.5 text-ink-muted" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            )}
            {isCompliantNow ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-success-soft text-success-text">
                已达标 ✅
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-danger-soft text-danger-text">
                差 {formatHMS(remainingStudyNeeded)}
              </span>
            )}
          </div>
        </div>

        {showStopwatch ? (
          <div className="ot-card rounded-2xl px-4 py-5 flex flex-col items-center justify-center space-y-2.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-text">
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>游戏秒表</span>
              {isRunning && activeSegment?.phase === 'GAME' && (
                <span className="w-1.5 h-1.5 rounded-full bg-current ot-live-dot" />
              )}
            </div>
            <div className="font-mono text-[40px] leading-none font-light tracking-tight tabular-nums text-ink">
              {formatStopwatch(liveTimers.gameMs)}
            </div>
            <div className="w-full pt-2 border-t border-line flex items-center justify-between text-[11px] text-ink-secondary">
              <span>
                已学 <strong className="font-mono text-success-text">{formatHMS(liveTimers.studySec)}</strong>
              </span>
              <span>
                待补 <strong className="font-mono text-brand-text">{formatHMS(remainingStudyNeeded)}</strong>
              </span>
            </div>
          </div>
        ) : (
          <div className="ot-card rounded-2xl p-3 flex flex-col items-center space-y-2.5">
            <div className="relative flex items-center justify-center">
              <CountdownCircleTimer
                key={`${activeEvent.id}-${studyTargetSec}-${activeSegment?.id ?? 'paused'}-${isOvertime ? 'ot' : 'cd'}`}
                isPlaying={isStudyPlaying}
                duration={isOvertime ? 1 : Math.max(1, studyTargetSec)}
                initialRemainingTime={isOvertime ? 1 : remainingCountdownSec}
                size={172}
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
                      className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                        isOvertime ? 'text-success-text' : 'text-brand-text'
                      }`}
                    >
                      <Timer className="w-3 h-3" />
                      <span>
                        {isOvertime ? '超额正计时' : isRunning && activeSegment?.phase === 'STUDY' ? '学习倒计时' : '已暂停'}
                      </span>
                      {isRunning && activeSegment?.phase === 'STUDY' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-current ot-live-dot" />
                      )}
                    </div>
                    <div
                      className={`font-mono text-[30px] leading-tight font-light tracking-tight tabular-nums mt-0.5 ${
                        isOvertime ? 'text-success-text font-medium' : 'text-ink'
                      }`}
                    >
                      {isOvertime ? `+${formatTimerClock(overtimeSec)}` : formatTimerClock(remainingCountdownSec)}
                    </div>
                    <div className="text-[10px] text-ink-secondary font-mono mt-0.5">
                      累计 {formatHMS(liveTimers.studySec)}
                    </div>
                  </div>
                )}
              </CountdownCircleTimer>
            </div>

            {overtimeAlertVisible && isOvertime && (
              <div className="ot-slide-down w-full px-2.5 py-1.5 rounded-lg bg-success-soft border border-success-border text-[11px] text-success-text flex items-center justify-center gap-1.5">
                <Bell className="w-3 h-3 shrink-0" />
                <span>目标已达成！正继续记录超额学习时长</span>
              </div>
            )}

            <div className="w-full space-y-1">
              <div className="flex items-center justify-between text-[10px] text-ink-muted px-0.5">
                <span>快捷加时 / 重设倒计时</span>
                {liveTimers.gameSec > 0 && (
                  <span className="font-mono text-brand-text">游戏 {formatHMS(liveTimers.gameSec)}</span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {STUDY_PRESET_MINUTES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onOverrideStudyMinutes(m)}
                    className="ot-btn-secondary py-1 rounded-lg text-[11px] font-mono font-medium"
                    title={`从当前时刻起倒计时 ${m} 分钟`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeSegment && !isOwnedByMe && (
          <div className="px-2.5 py-1.5 rounded-lg bg-warning-soft border border-warning-border text-[11px] text-warning-text flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>当前正由「{activeOwnerName}」计时，点击下方按钮可手动接管互斥锁</span>
          </div>
        )}

        {(!activeSegment || !isOwnedByMe || !activeEvent.study_title || !activeEvent.game_title) && (
          <input
            type="text"
            value={titleInput}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="接力/切换时可补充学习或游戏名称..."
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
                    <Timer className="w-3.5 h-3.5" /> 转学习计时
                  </>
                ) : (
                  <>
                    <Gamepad2 className="w-3.5 h-3.5" /> 转游戏秒表
                  </>
                )}
              </button>
            ) : (
              <div className="py-2.5 rounded-full bg-subtle text-ink-muted text-[11px] flex items-center justify-center">
                离线纯学习中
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
              {activeSegment ? '接管学习计时' : '继续学习计时'}
            </button>
            <button
              onClick={() => !isOffline && onRelay('GAME')}
              disabled={busy || isOffline}
              className={`py-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 ${
                isOffline ? 'bg-subtle text-ink-muted cursor-not-allowed' : 'ot-btn-secondary'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              {activeSegment ? '接管游戏秒表' : '继续游戏秒表'}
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
          {isCompliantNow ? '完结事件（记为成功 ✅）' : '完结事件（未达标将记为失败 ❌）'}
        </button>
      </div>
    </div>
  )
}
