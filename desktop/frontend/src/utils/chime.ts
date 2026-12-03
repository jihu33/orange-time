const MUTE_STORAGE_KEY = 'ot-study-timer-muted'

export function getTimerMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function setTimerMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0')
  } catch {
    // ignore storage errors
  }
}

// Plays a gentle iPhone-inspired two-tone harmonic chime using Web Audio API.
export function playTimerChime(): void {
  if (getTimerMuted()) return
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    // Two soft crystalline bell notes (C6 -> E6 -> G6 gentle arpeggio)
    const notes = [
      { freq: 1046.5, start: 0, dur: 0.45, gain: 0.14 },
      { freq: 1318.5, start: 0.16, dur: 0.55, gain: 0.12 },
      { freq: 1567.98, start: 0.34, dur: 0.75, gain: 0.1 },
    ]

    for (const n of notes) {
      const osc = ctx.createOscillator()
      const gainNode = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(n.freq, now + n.start)

      gainNode.gain.setValueAtTime(0.0001, now + n.start)
      gainNode.gain.exponentialRampToValueAtTime(n.gain, now + n.start + 0.025)
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur)

      osc.connect(gainNode)
      gainNode.connect(ctx.destination)
      osc.start(now + n.start)
      osc.stop(now + n.start + n.dur + 0.05)
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {})
    }, 1400)
  } catch {
    // Web Audio may be unavailable or blocked; fail silently
  }
}
