import { formatStopwatch, type LiveTimers } from '../hooks/useLiveTimers'
import type { EventSegment, TimeEvent } from '../types'

interface CompactCapsuleProps {
  activeEvent: TimeEvent | null
  activeSegment: EventSegment | null
  liveTimers: LiveTimers
  studyTargetSec: number
  isMorphing: boolean
  onExpand: () => void
}

function formatCompactTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rem = s % 60
  const pad2 = (n: number) => String(n).padStart(2, '0')
  if (h > 0) return `${h}:${pad2(m)}:${pad2(rem)}`
  return `${pad2(m)}:${pad2(rem)}`
}

export function CompactCapsule({
  activeEvent,
  activeSegment,
  liveTimers,
  studyTargetSec,
  isMorphing,
  onExpand,
}: CompactCapsuleProps) {
  const isRunning = Boolean(activeEvent && activeSegment && !activeSegment.end_at)
  const isGame =
    activeSegment?.phase === 'GAME' ||
    (!activeSegment && Boolean(activeEvent && activeEvent.total_game_sec > 0 && activeEvent.total_study_sec === 0))
  const isOvertime = !isGame && liveTimers.studySec >= studyTargetSec

  const timeText = !activeEvent
    ? '待机'
    : isGame
      ? formatStopwatch(liveTimers.gameMs)
      : isOvertime
        ? `+${formatCompactTimer(liveTimers.studySec - studyTargetSec)}`
        : formatCompactTimer(Math.max(0, studyTargetSec - liveTimers.studySec))

  const dotColor = !activeEvent
    ? 'bg-ink-muted'
    : isGame
      ? 'bg-brand'
      : isOvertime
        ? 'bg-success-text'
        : 'bg-brand'

  return (
    <div
      className={`wails-drag h-full w-full px-3 flex items-center justify-center bg-base rounded-full border border-line shadow-xl transition-all duration-150 ease-out ${
        isMorphing ? 'opacity-0 scale-95' : 'animate-capsule-enter'
      }`}
    >
      <div
        onDoubleClick={onExpand}
        className="wails-nodrag cursor-pointer select-none inline-flex items-center gap-2 px-1.5 py-1 rounded-full"
        title="双击展开主面板 · 拖动边缘可移动"
      >
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor} ${isRunning ? 'ot-live-dot' : ''}`} />
        <span
          className={`font-mono text-base font-medium tracking-tight tabular-nums leading-none ${
            activeEvent && !isGame && isOvertime ? 'text-success-text' : 'text-ink'
          }`}
        >
          {timeText}
        </span>
      </div>
    </div>
  )
}
