import { BookOpen, Gamepad2, Maximize2 } from 'lucide-react'
import { formatHMS } from '../../../../shared/ui/format'
import type { EventSegment, TimeEvent } from '../types'
import type { LiveTimers } from '../hooks/useLiveTimers'

interface CompactCapsuleProps {
  activeEvent: TimeEvent | null
  activeSegment: EventSegment | null
  liveTimers: LiveTimers
  remainingStudyNeeded: number
  isOffline: boolean
  isMorphing: boolean
  onExpand: () => void
}

export function CompactCapsule({
  activeEvent,
  activeSegment,
  liveTimers,
  remainingStudyNeeded,
  isOffline,
  isMorphing,
  onExpand,
}: CompactCapsuleProps) {
  const runningPhase = activeSegment?.phase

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
          <BookOpen className="w-4 h-4 text-success-text shrink-0" />
        ) : (
          <span className="w-2.5 h-2.5 rounded-full bg-brand shrink-0" />
        )}
        <div className="flex flex-col leading-tight truncate">
          <span className="font-mono text-sm font-bold tracking-tight tabular-nums text-ink">
            {activeEvent
              ? formatHMS(runningPhase === 'GAME' ? liveTimers.gameSec : liveTimers.studySec)
              : '待机中'}
          </span>
          <span className="text-[10px] text-ink-secondary truncate">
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
      <button onClick={onExpand} className="wails-nodrag ot-icon-btn p-1.5 rounded-lg" title="展开挂件">
        <Maximize2 className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
