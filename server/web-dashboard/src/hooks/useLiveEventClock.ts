import { useEffect, useMemo, useState } from 'react'
import type { EventSegment, TimeEvent } from '../types'

export interface LiveEventClock {
  isRunning: boolean
  gameSec: number
  studySec: number
  segmentElapsedSec: number
  netDeltaSec: number
  debtSec: number
  isCompliantNow: boolean
  syncedNowMs: number
}

/**
 * Ticks every 1 second ONLY when an event segment is actively running.
 * When idle or paused, ticks once every 30 seconds so cutoff countdowns stay fresh with zero CPU drain.
 */
export function useLiveEventClock(
  activeEvent: TimeEvent | null,
  activeSegment: EventSegment | null,
  serverTimeOffsetMs: number,
): LiveEventClock {
  const isRunning = Boolean(activeEvent && activeSegment && !activeSegment.end_at)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    setNowMs(Date.now())
    const intervalMs = isRunning ? 1000 : 30_000
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [isRunning, activeSegment?.id])

  return useMemo(() => {
    const syncedNowMs = nowMs + serverTimeOffsetMs
    if (!activeEvent) {
      return {
        isRunning: false,
        gameSec: 0,
        studySec: 0,
        segmentElapsedSec: 0,
        netDeltaSec: 0,
        debtSec: 0,
        isCompliantNow: false,
        syncedNowMs,
      }
    }

    let segmentElapsedSec = 0
    if (activeSegment && !activeSegment.end_at) {
      const startMs = new Date(activeSegment.start_at).getTime()
      if (!Number.isNaN(startMs)) {
        segmentElapsedSec = Math.max(0, Math.floor((syncedNowMs - startMs) / 1000))
      }
    }

    const gameSec = activeEvent.total_game_sec + (activeSegment?.phase === 'GAME' ? segmentElapsedSec : 0)
    const studySec = activeEvent.total_study_sec + (activeSegment?.phase === 'STUDY' ? segmentElapsedSec : 0)
    const netDeltaSec = studySec - gameSec
    const debtSec = Math.max(0, gameSec - studySec)
    const isCompliantNow = studySec >= gameSec && (studySec > 0 || gameSec > 0)

    return {
      isRunning,
      gameSec,
      studySec,
      segmentElapsedSec,
      netDeltaSec,
      debtSec,
      isCompliantNow,
      syncedNowMs,
    }
  }, [activeEvent, activeSegment, isRunning, nowMs, serverTimeOffsetMs])
}
