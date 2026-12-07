const TOKEN_KEY = 'orange-time-api-token'

export class UnauthorizedError extends Error {
  constructor(message = '需要有效的 API Token 才能访问统计看板') {
    super(message)
    this.name = 'UnauthorizedError'
  }
}

// Capture ?token=... once on load (e.g. opened from desktop widget) and strip it from the URL bar.
export function bootstrapTokenFromURL(): void {
  try {
    const url = new URL(window.location.href)
    const token = url.searchParams.get('token')
    if (token) {
      localStorage.setItem(TOKEN_KEY, token.trim())
      url.searchParams.delete('token')
      window.history.replaceState({}, '', url.pathname + url.search + url.hash)
    }
  } catch {
    // ignore URL/storage errors
  }
}

export function getStoredToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setStoredToken(token: string): void {
  try {
    const trimmed = token.trim()
    if (trimmed) {
      localStorage.setItem(TOKEN_KEY, trimmed)
    } else {
      localStorage.removeItem(TOKEN_KEY)
    }
  } catch {
    // ignore
  }
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  const token = getStoredToken()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  const res = await fetch(path, { ...init, headers })
  if (res.status === 401) {
    throw new UnauthorizedError()
  }
  return res
}
