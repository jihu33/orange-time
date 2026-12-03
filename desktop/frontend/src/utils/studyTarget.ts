export const STUDY_PRESET_MINUTES = [15, 30, 45, 60] as const
export const DEFAULT_STUDY_MINUTES = 30

const DEFAULT_MIN_KEY = 'ot-default-study-minutes'
const EVENT_TARGETS_KEY = 'ot-event-study-targets'
const MAX_STORED_EVENTS = 30

export function getSavedStudyMinutes(): number {
  try {
    const raw = Number(window.localStorage.getItem(DEFAULT_MIN_KEY))
    if (Number.isFinite(raw) && raw >= 1 && raw <= 360) return Math.round(raw)
  } catch {
    // ignore
  }
  return DEFAULT_STUDY_MINUTES
}

export function saveStudyMinutes(minutes: number): void {
  try {
    const clamped = Math.max(1, Math.min(360, Math.round(minutes)))
    window.localStorage.setItem(DEFAULT_MIN_KEY, String(clamped))
  } catch {
    // ignore
  }
}

function readEventTargetMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(EVENT_TARGETS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, number>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function getEventStudyTarget(eventId: string): number | null {
  const map = readEventTargetMap()
  const val = map[eventId]
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null
}

export function setEventStudyTarget(eventId: string, targetSec: number): void {
  try {
    const map = readEventTargetMap()
    map[eventId] = Math.max(60, Math.round(targetSec))
    const keys = Object.keys(map)
    if (keys.length > MAX_STORED_EVENTS) {
      for (const k of keys.slice(0, keys.length - MAX_STORED_EVENTS)) {
        delete map[k]
      }
    }
    window.localStorage.setItem(EVENT_TARGETS_KEY, JSON.stringify(map))
  } catch {
    // ignore
  }
}

export function resolveEventStudyTarget(eventId: string, gameSec: number, fallbackMinutes: number): number {
  const saved = getEventStudyTarget(eventId)
  if (saved !== null) return saved
  if (gameSec > 0) return Math.max(60, gameSec)
  return Math.max(60, Math.round(fallbackMinutes) * 60)
}
