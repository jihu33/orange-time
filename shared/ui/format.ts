import type { TimeEvent } from './types'

export function formatHMS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':')
}

export function formatHMCompact(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

export function formatHMChinese(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h}小时 ${m}分钟`
  return `${m}分钟`
}

export function formatClock(iso?: string): string {
  if (!iso) return '进行中'
  const d = new Date(iso)
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function eventKindLabel(ev: TimeEvent): string {
  if (ev.total_game_sec > 0 && ev.total_study_sec > 0) return '复合对冲（游戏 + 学习）'
  if (ev.total_game_sec === 0) return ev.created_offline ? '外出单独学习' : '单独学习'
  return '单独游戏'
}
