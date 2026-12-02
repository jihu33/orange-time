import { useEffect, useMemo, useState } from 'react'
import type { EventSegment, TimeEvent } from '../types'

export interface LiveTimers {
  gameSec: number
  studySec: number
  segElapsed: number
}

// Runs a 1s interval ONLY when an event segment is actively running,
// and applies serverTimeOffsetMs so multiple PCs with skewed local clocks display identical seconds.
export function useLiveTimers(
  activeEvent: TimeEvent | null,
  activeSegment: EventSegment | null,
  serverTimeOffsetMs: number,
): LiveTimers {
  const isRunning = Boolean(activeEvent && activeSegment && !activeSegment.end_at)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!isRunning) return
    setNowMs(Date.now())
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [isRunning, activeSegment?.id])

  return useMemo(() => {
    if (!activeEvent) return { gameSec: 0, studySec: 0, segElapsed: 0 }
    let segElapsed = 0
    if (activeSegment && !activeSegment.end_at) {
      const syncedNowMs = nowMs + serverTimeOffsetMs
      segElapsed = Math.max(0, Math.floor((syncedNowMs - new Date(activeSegment.start_at).getTime()) / 1000))
    }
    const gameSec = activeEvent.total_game_sec + (activeSegment?.phase === 'GAME' ? segElapsed : 0)
    const studySec = activeEvent.total_study_sec + (activeSegment?.phase === 'STUDY' ? segElapsed : 0)
    return { gameSec, studySec, segElapsed }
  }, [activeEvent, activeSegment, nowMs, serverTimeOffsetMs])
}
