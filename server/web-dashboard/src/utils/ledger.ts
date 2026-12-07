import type {
  AppSettings,
  CalendarDaySummary,
  TimeEvent,
} from '../types'

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function parseISODateLocal(dayDate: string): Date {
  const [y, m, d] = dayDate.split('-').map((n) => Number(n))
  if (!y || !m || !d) return new Date()
  return new Date(y, m - 1, d)
}

export function formatISODateLocal(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function shiftLogicalDate(dayDate: string, deltaDays: number): string {
  const d = parseISODateLocal(dayDate)
  d.setDate(d.getDate() + deltaDays)
  return formatISODateLocal(d)
}

export function formatDateWithWeekday(dayDate: string): {
  shortMD: string
  yearMonth: string
  weekday: string
  fullCN: string
} {
  const d = parseISODateLocal(dayDate)
  const month = d.getMonth() + 1
  const day = d.getDate()
  const weekday = WEEKDAY_NAMES[d.getDay()] ?? ''
  return {
    shortMD: `${month}月${day}日`,
    yearMonth: `${d.getFullYear()}年${month}月`,
    weekday,
    fullCN: `${d.getFullYear()}年${month}月${day}日 · ${weekday}`,
  }
}

export function formatCutoffClock(settings: AppSettings): string {
  const h = String(settings.cutoff_hour ?? 4).padStart(2, '0')
  const m = String(settings.cutoff_minute ?? 0).padStart(2, '0')
  return `${h}:${m}`
}

export function computeSecondsUntilCutoff(nowMs: number, settings: AppSettings): number {
  const now = new Date(nowMs)
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    settings.cutoff_hour ?? 4,
    settings.cutoff_minute ?? 0,
    0,
    0,
  )
  if (now.getTime() >= target.getTime()) {
    target.setDate(target.getDate() + 1)
  }
  return Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000))
}

export function formatDurationSmart(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) {
    return m > 0 ? `${h}h ${m}m` : `${h}h`
  }
  if (m > 0) {
    return sec > 0 && m < 10 ? `${m}m ${sec}s` : `${m}m`
  }
  return `${sec}s`
}

export function formatSignedDelta(deltaSec: number): string {
  if (deltaSec === 0) return '0m 持平'
  const sign = deltaSec > 0 ? '+' : '-'
  return `${sign}${formatDurationSmart(Math.abs(deltaSec))}`
}

export function formatTimeHM(iso?: string): string {
  if (!iso) return '进行中'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '--:--'
  return d.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function formatRelativeAgo(iso: string, nowMs: number): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return '未知'
  const diffSec = Math.max(0, Math.floor((nowMs - t) / 1000))
  if (diffSec < 60) return '刚刚在线'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`
  const days = Math.floor(diffSec / 86400)
  if (days <= 30) return `${days} 天前`
  return new Date(iso).toLocaleDateString('zh-CN')
}

export type EventArchetype = 'composite' | 'offline_study' | 'study_only' | 'game_only'

export function classifyEventArchetype(ev: TimeEvent, liveGameSec?: number, liveStudySec?: number): EventArchetype {
  const g = liveGameSec ?? ev.total_game_sec
  const s = liveStudySec ?? ev.total_study_sec
  if ((g > 0 || Boolean(ev.game_title)) && (s > 0 || Boolean(ev.study_title))) {
    if (g > 0 && s > 0) return 'composite'
  }
  if (g > 0 && s > 0) return 'composite'
  if (g === 0 && (s > 0 || Boolean(ev.study_title))) {
    return ev.created_offline ? 'offline_study' : 'study_only'
  }
  if (s === 0 && (g > 0 || Boolean(ev.game_title))) {
    return 'game_only'
  }
  return 'composite'
}

export function archetypeMeta(archetype: EventArchetype): { label: string; badgeClass: string } {
  switch (archetype) {
    case 'composite':
      return {
        label: '1:1 复合对冲',
        badgeClass: 'bg-brand-soft text-brand-text border-brand-border',
      }
    case 'offline_study':
      return {
        label: '外出纯学习',
        badgeClass: 'bg-subtle text-ink-secondary border-line-strong',
      }
    case 'study_only':
      return {
        label: '单独学习',
        badgeClass: 'bg-brand-soft/70 text-brand-text border-line',
      }
    case 'game_only':
      return {
        label: '单独游戏 · 未对冲',
        badgeClass: 'bg-game-soft text-game-text border-game-border',
      }
  }
}

export function closeTriggerLabel(trigger?: string): string {
  switch (trigger) {
    case 'USER_FINISH':
      return '手动完结'
    case 'NEXT_EVENT':
      return '开启新事件归档'
    case 'HARD_CUTOFF':
      return '作息分界点一刀切'
    case 'OFFLINE_STUDY_FINISH':
      return '离线学习同步归档'
    default:
      return ''
  }
}

export function stopReasonLabel(reason?: string): string {
  switch (reason) {
    case 'MANUAL_PAUSE':
      return '手动暂停'
    case 'RELAY_SWITCH':
      return '接力切换'
    case 'PREEMPTED':
      return '跨机接管'
    case 'IDLE_TIMEOUT':
      return '防挂机回拨'
    case 'USER_FINISH':
      return '完结归档'
    case 'HARD_CUTOFF':
      return '到点一刀切'
    case 'HEARTBEAT_TIMEOUT':
      return '断线保护暂停'
    default:
      return ''
  }
}

export function usageSourceLabel(source?: string): string {
  switch (source) {
    case 'DESKTOP_BG_PROBE':
      return '后台四维探针'
    case 'IOS_SHORTCUT':
      return 'iOS 截屏快捷指令'
    case 'MAC_KNOWLEDGEC':
      return 'macOS 屏幕时间'
    default:
      return source || '自动采集'
  }
}

export interface PeriodMetrics {
  activeDaysCount: number
  zeroFailStreak: number
  totalSuccessEvents: number
  totalFailedEvents: number
  complianceRatePct: number | null
  totalStudySec: number
  totalGameSec: number
  totalDeviceSec: number
  netStudyDeltaSec: number
  studyGameRatio: number | null
}

export function computePeriodMetrics(days: CalendarDaySummary[], windowDays?: number): PeriodMetrics {
  const sortedDesc = [...days].sort((a, b) => b.day_date.localeCompare(a.day_date))
  const sliced = windowDays ? sortedDesc.slice(0, windowDays) : sortedDesc

  let totalSuccessEvents = 0
  let totalFailedEvents = 0
  let totalStudySec = 0
  let totalGameSec = 0
  let totalDeviceSec = 0
  let activeDaysCount = 0

  for (const d of sliced) {
    totalSuccessEvents += d.success_event_count
    totalFailedEvents += d.failed_event_count
    totalStudySec += d.total_study_sec
    totalGameSec += d.total_game_sec
    totalDeviceSec += d.total_device_sec
    if (d.success_event_count + d.failed_event_count > 0 || d.total_device_sec > 0) {
      activeDaysCount++
    }
  }

  // Consecutive days with >= 1 success event and 0 failed events (skipping empty today if today has 0 settled events yet)
  let zeroFailStreak = 0
  for (let i = 0; i < sortedDesc.length; i++) {
    const d = sortedDesc[i]
    const totalEv = d.success_event_count + d.failed_event_count
    if (totalEv === 0) {
      if (i === 0) continue
      break
    }
    if (d.failed_event_count === 0 && d.success_event_count > 0) {
      zeroFailStreak++
    } else {
      break
    }
  }

  const totalEvents = totalSuccessEvents + totalFailedEvents
  const complianceRatePct = totalEvents > 0 ? Math.round((totalSuccessEvents / totalEvents) * 100) : null
  const studyGameRatio = totalGameSec > 0 ? Number((totalStudySec / totalGameSec).toFixed(2)) : null

  return {
    activeDaysCount,
    zeroFailStreak,
    totalSuccessEvents,
    totalFailedEvents,
    complianceRatePct,
    totalStudySec,
    totalGameSec,
    totalDeviceSec,
    netStudyDeltaSec: totalStudySec - totalGameSec,
    studyGameRatio,
  }
}
