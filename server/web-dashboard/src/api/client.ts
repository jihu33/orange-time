import type {
  AppSettings,
  CalendarDaySummary,
  DailyReportResponse,
  IPhoneScreenTimeRequest,
  IPhoneScreenTimeResponse,
  StateSnapshot,
} from '../types'

const TOKEN_STORAGE_KEY = 'orange-time-api-token'

export class UnauthorizedError extends Error {
  constructor(message = '需要 API Token 鉴权') {
    super(message)
    this.name = 'UnauthorizedError'
  }
}

export function captureTokenFromURL(): string {
  if (typeof window === 'undefined') return ''
  try {
    const url = new URL(window.location.href)
    const urlToken = url.searchParams.get('token')?.trim()
    if (urlToken) {
      localStorage.setItem(TOKEN_STORAGE_KEY, urlToken)
      url.searchParams.delete('token')
      const cleanSearch = url.searchParams.toString()
      const nextUrl = `${url.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${url.hash}`
      window.history.replaceState({}, '', nextUrl)
      return urlToken
    }
    return localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function getStoredToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function setStoredToken(token: string): void {
  try {
    const trimmed = token.trim()
    if (trimmed) {
      localStorage.setItem(TOKEN_STORAGE_KEY, trimmed)
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken()
  const headers = new Headers(init?.headers)
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const res = await fetch(path, {
    ...init,
    headers,
  })

  if (res.status === 401) {
    throw new UnauthorizedError()
  }

  if (!res.ok) {
    let errMsg = `请求失败 (${res.status})`
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) errMsg = body.error
    } catch {
      // ignore json parse error
    }
    throw new Error(errMsg)
  }

  return (await res.json()) as T
}

export function fetchStateSnapshot(signal?: AbortSignal): Promise<StateSnapshot> {
  return apiRequest<StateSnapshot>('/api/v1/state', { signal })
}

export function fetchCalendarDays(limit = 180, signal?: AbortSignal): Promise<CalendarDaySummary[]> {
  return apiRequest<CalendarDaySummary[]>(`/api/v1/days?limit=${limit}`, { signal })
}

export function fetchDailyReport(dayDate: string, signal?: AbortSignal): Promise<DailyReportResponse> {
  return apiRequest<DailyReportResponse>(`/api/v1/days/${encodeURIComponent(dayDate)}`, { signal })
}

export function saveServerSettings(settings: AppSettings): Promise<AppSettings> {
  return apiRequest<AppSettings>('/api/v1/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  })
}

export function submitIPhoneScreenTime(payload: IPhoneScreenTimeRequest): Promise<IPhoneScreenTimeResponse> {
  return apiRequest<IPhoneScreenTimeResponse>('/api/v1/iphone/screentime', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function buildRealtimeWSUrl(viewerID: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const params = new URLSearchParams()
  // Attaches an in-memory viewer client so the Go coordinator broadcasts live snapshots
  // without registering a persistent row in the SQLite devices table.
  params.set('device_id', viewerID)
  const token = getStoredToken()
  if (token) {
    params.set('token', token)
  }
  return `${proto}//${window.location.host}/ws?${params.toString()}`
}
