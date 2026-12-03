import { Gamepad2, Maximize2, Timer } from 'lucide-react'
import { formatHMS } from '../../../../shared/ui/format'
import type { LiveTimers } from '../hooks/useLiveTimers'
import type { EventSegment, TimeEvent } from '../types'

interface CompactCapsuleProps {
  activeEvent: TimeEvent | null
  activeSegment: EventSegment | null
  liveTimers: LiveTimers
  studyTargetSec: number
  remainingStudyNeeded: number
  isOffline: boolean
  isMorphing: boolean
  onExpand: () => void
}

export function CompactCapsule({
  activeEvent,
  activeSegment,
  liveTimers,
  studyTargetSec,
  remainingStudyNeeded,
  isOffline,
  isMorphing,
  onExpand,
}: CompactCapsuleProps) {
  const runningPhase = activeSegment?.phase
  const isOvertime = liveTimers.studySec >= studyTargetSec
  const studyDisplay = isOvertime
    ? `+${formatHMS(liveTimers.studySec - studyTargetSec)}`
    : formatHMS(Math.max(0, studyTargetSec - liveTimers.studySec))

  return (
    <div
      className={`wails-drag h-full w-full px-3 flex items-center justify-between gap-2 bg-base rounded-2xl border border-line shadow-xl transition-all duration-150 ease-out ${
        isMorphing ? 'opacity-0 scale-95' : 'animate-capsule-enter'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {runningPhase === 'GAME' ? (
          <Gamepad2 className="w-4 h-4 text-brand shrink-0" />
        ) : runningPhase === 'STUDY' ? (
          <Timer className={`w-4 h-4 shrink-0 ${isOvertime ? 'text-success-text' : 'text-brand-text'}`} />
        ) : (
          <span className="w-2.5 h-2.5 rounded-full bg-brand shrink-0" />
        )}
        <div className="flex flex-col leading-tight truncate">
          <span
            className={`font-mono text-sm font-bold tracking-tight tabular-nums ${
              runningPhase === 'STUDY' && isOvertime ? 'text-success-text' : 'text-ink'
            }`}
          >
            {!activeEvent
              ? '待机中'
              : runningPhase === 'GAME'
                ? formatHMS(liveTimers.gameSec)
                : studyDisplay}
          </span>
          <span className="text-[10px] text-ink-secondary truncate">
            {activeEvent
              ? runningPhase === 'GAME'
                ? `秒表 · 需补学 ${formatHMS(remainingStudyNeeded)}`
                : isOvertime
                  ? '超额学习中 · 已达目标 ✅'
                  : remainingStudyNeeded > 0
                    ? `倒计时 · 还需学 ${formatHMS(remainingStudyNeeded)}`
                    : '学习倒计时 · 已达标 ✅'
              : isOffline
                ? '外出纯学习模式'
                : '等待开始事件'}
          </span>
        </div>
      </div>
      <button onClick={onExpand} className="wails-nodrag ot-icon-btn p-1.5 rounded-lg" title="展开挂件">
        <Maximize2 className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
