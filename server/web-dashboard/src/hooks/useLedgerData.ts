import { useCallback, useEffect, useRef, useState } from 'react'
import {
  buildRealtimeWSUrl,
  captureTokenFromURL,
  fetchCalendarDays,
  fetchDailyReport,
  fetchStateSnapshot,
  setStoredToken,
  UnauthorizedError,
} from '../api/client'
import type {
  CalendarDaySummary,
  ConnectionState,
  DailyReportResponse,
  DayCutoffResetPayload,
  StateSnapshot,
} from '../types'

export interface UseLedgerDataResult {
  connection: ConnectionState
  snapshot: StateSnapshot | null
  serverOffsetMs: number
  selectedDate: string
  todayDate: string
  dailyReport: DailyReportResponse | null
  calendarDays: CalendarDaySummary[]
  loadingDay: boolean
  errorMessage: string | null
  cutoffNotice: string | null
  selectDate: (dayDate: string) => void
  refreshAll: () => Promise<void>
  applyTokenAndReload: (token: string) => void
  dismissCutoffNotice: () => void
}

function makeViewerID(): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `web-ledger-${rand}`
}

export function useLedgerData(): UseLedgerDataResult {
  // Capture ?token=... on initial load before any API or WS calls
  const [authVersion, setAuthVersion] = useState(() => {
    captureTokenFromURL()
    return 0
  })

  const [connection, setConnection] = useState<ConnectionState>('connecting')
  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null)
  const [serverOffsetMs, setServerOffsetMs] = useState(0)
  const [todayDate, setTodayDate] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const [dailyReport, setDailyReport] = useState<DailyReportResponse | null>(null)
  const [calendarDays, setCalendarDays] = useState<CalendarDaySummary[]>([])
  const [loadingDay, setLoadingDay] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [cutoffNotice, setCutoffNotice] = useState<string | null>(null)
  const [snapshotRev, setSnapshotRev] = useState(0)

  const viewerIDRef = useRef<string>(makeViewerID())
  const selectedDateRef = useRef<string>('')
  const todayDateRef = useRef<string>('')

  selectedDateRef.current = selectedDate
  todayDateRef.current = todayDate

  const ingestSnapshot = useCallback((snap: StateSnapshot) => {
    setSnapshot(snap)
    if (snap.server_time) {
      const srvMs = new Date(snap.server_time).getTime()
      if (!Number.isNaN(srvMs)) {
        setServerOffsetMs(srvMs - Date.now())
      }
    }
    if (snap.today_date) {
      const prevToday = todayDateRef.current
      setTodayDate(snap.today_date)
      // Auto-advance selectedDate when initial load or when viewing today across a day rollover
      setSelectedDate((curr) => {
        if (!curr || curr === prevToday) return snap.today_date
        return curr
      })
    }
    setSnapshotRev((v) => v + 1)
  }, [])

  // Initial HTTP bootstrap + periodic background refresh (keeps background probe usages updated)
  const loadCoreState = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [snap, days] = await Promise.all([
          fetchStateSnapshot(signal),
          fetchCalendarDays(180, signal),
        ])
        if (signal?.aborted) return
        setErrorMessage(null)
        ingestSnapshot(snap)
        setCalendarDays(days)
        setConnection((prev) => (prev === 'live' ? 'live' : 'polling'))
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (err instanceof UnauthorizedError) {
          setConnection('unauthorized')
          setErrorMessage(null)
          return
        }
        setConnection((prev) => (prev === 'live' ? 'live' : 'offline'))
        setErrorMessage(err instanceof Error ? err.message : '无法连接到服务端')
      }
    },
    [ingestSnapshot],
  )

  // Fetch selected day's detailed report whenever selectedDate or snapshotRev changes
  useEffect(() => {
    if (!selectedDate || connection === 'unauthorized') return
    const ctrl = new AbortController()
    setLoadingDay(true)

    Promise.all([
      fetchDailyReport(selectedDate, ctrl.signal),
      fetchCalendarDays(180, ctrl.signal),
    ])
      .then(([report, days]) => {
        if (ctrl.signal.aborted) return
        setDailyReport(report)
        setCalendarDays(days)
        setErrorMessage(null)
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (err instanceof UnauthorizedError) {
          setConnection('unauthorized')
          return
        }
        setErrorMessage(err instanceof Error ? err.message : '加载当日账本失败')
      })
      .finally(() => {
        if (!ctrl.signal.aborted) {
          setLoadingDay(false)
        }
      })

    return () => ctrl.abort()
  }, [selectedDate, snapshotRev, authVersion, connection])

  // Bootstrap + 45s background sync (captures silent desktop BG probe & iOS shortcut updates)
  useEffect(() => {
    const ctrl = new AbortController()
    void loadCoreState(ctrl.signal)

    const timer = window.setInterval(() => {
      void loadCoreState()
    }, 45_000)

    return () => {
      ctrl.abort()
      window.clearInterval(timer)
    }
  }, [loadCoreState, authVersion])

  // Real-time WebSocket stream for instant event start/relay/pause/finish & 04:00 cutoff notifications
  useEffect(() => {
    if (connection === 'unauthorized') return
    let unmounted = false
    let ws: WebSocket | null = null
    let reconnectTimer: number | null = null

    const connect = () => {
      if (unmounted) return
      try {
        ws = new WebSocket(buildRealtimeWSUrl(viewerIDRef.current))
      } catch {
        return
      }

      ws.onopen = () => {
        if (unmounted) return
        setConnection('live')
        setErrorMessage(null)
      }

      ws.onmessage = (ev) => {
        if (unmounted || typeof ev.data !== 'string') return
        try {
          const msg = JSON.parse(ev.data) as { type: string; payload?: unknown }
          if (msg.type === 'state_snapshot' && msg.payload) {
            ingestSnapshot(msg.payload as StateSnapshot)
          } else if (msg.type === 'day_cutoff_reset' && msg.payload) {
            const p = msg.payload as DayCutoffResetPayload
            setCutoffNotice(
              `已到达作息分界点，${p.settled_day} 账本已完成严格一刀切封账，自动切换至新一日 ${p.new_day}。`,
            )
          }
        } catch {
          // ignore malformed ws frame
        }
      }

      ws.onclose = () => {
        if (unmounted) return
        setConnection((prev) => (prev === 'unauthorized' ? 'unauthorized' : 'polling'))
        reconnectTimer = window.setTimeout(connect, 4000)
      }

      ws.onerror = () => {
        ws?.close()
      }
    }

    connect()

    return () => {
      unmounted = true
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      ws?.close()
    }
  }, [authVersion, ingestSnapshot, connection === 'unauthorized']) // eslint-disable-line react-hooks/exhaustive-deps

  const refreshAll = useCallback(async () => {
    await loadCoreState()
    if (selectedDateRef.current) {
      setSnapshotRev((v) => v + 1)
    }
  }, [loadCoreState])

  const applyTokenAndReload = useCallback((token: string) => {
    setStoredToken(token)
    setConnection('connecting')
    setErrorMessage(null)
    setAuthVersion((v) => v + 1)
  }, [])

  return {
    connection,
    snapshot,
    serverOffsetMs,
    selectedDate,
    todayDate,
    dailyReport,
    calendarDays,
    loadingDay,
    errorMessage,
    cutoffNotice,
    selectDate: setSelectedDate,
    refreshAll,
    applyTokenAndReload,
    dismissCutoffNotice: () => setCutoffNotice(null),
  }
}
