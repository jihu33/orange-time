import { useEffect, useMemo, useState } from 'react'
import type { EventSegment, TimeEvent } from '../types'

export interface LiveTimers {
  gameSec: number
  gameMs: number
  studySec: number
  segElapsed: number
}

export function formatStopwatch(totalMs: number): string {
  const clamped = Math.max(0, Math.floor(totalMs))
  const totalSec = Math.floor(clamped / 1000)
  const cs = Math.floor((clamped % 1000) / 10)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const pad2 = (n: number) => String(n).padStart(2, '0')
  if (h > 0) {
    return `${h}:${pad2(m)}:${pad2(s)}.${pad2(cs)}`
  }
  return `${pad2(m)}:${pad2(s)}.${pad2(cs)}`
}

// Runs a 1s interval for Study Timer, and upgrades to requestAnimationFrame
// ONLY when Game Stopwatch is actively running and visible (highPrecision = true).
export function useLiveTimers(
  activeEvent: TimeEvent | null,
  activeSegment: EventSegment | null,
  serverTimeOffsetMs: number,
  highPrecision = false,
): LiveTimers {
  const isRunning = Boolean(activeEvent && activeSegment && !activeSegment.end_at)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!isRunning) return
    setNowMs(Date.now())

    if (highPrecision) {
      let rafId = 0
      const tick = () => {
        setNowMs(Date.now())
        rafId = window.requestAnimationFrame(tick)
      }
      rafId = window.requestAnimationFrame(tick)
      return () => window.cancelAnimationFrame(rafId)
    }

    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [isRunning, activeSegment?.id, highPrecision])

  return useMemo(() => {
    if (!activeEvent) return { gameSec: 0, gameMs: 0, studySec: 0, segElapsed: 0 }
    let segElapsedMs = 0
    if (activeSegment && !activeSegment.end_at) {
      const syncedNowMs = nowMs + serverTimeOffsetMs
      segElapsedMs = Math.max(0, syncedNowMs - new Date(activeSegment.start_at).getTime())
    }
    const segElapsed = Math.floor(segElapsedMs / 1000)
    const gameSec = activeEvent.total_game_sec + (activeSegment?.phase === 'GAME' ? segElapsed : 0)
    const gameMs = activeEvent.total_game_sec * 1000 + (activeSegment?.phase === 'GAME' ? segElapsedMs : 0)
    const studySec = activeEvent.total_study_sec + (activeSegment?.phase === 'STUDY' ? segElapsed : 0)
    return { gameSec, gameMs, studySec, segElapsed }
  }, [activeEvent, activeSegment, nowMs, serverTimeOffsetMs])
}
