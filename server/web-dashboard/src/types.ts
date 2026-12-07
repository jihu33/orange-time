export type {
  AppSettings,
  CalendarDaySummary,
  DailyReportResponse,
  Device,
  DeviceDailyUsage,
  EventSegment,
  EventStatus,
  EventWithSegments,
  LogicalDay,
  OSType,
  Phase,
  TimeEvent,
} from '../../../shared/ui/types'

import type {
  AppSettings,
  Device,
  EventSegment,
  TimeEvent,
} from '../../../shared/ui/types'

export interface StateSnapshot {
  server_time: string
  today_date: string
  settings: AppSettings
  active_event: TimeEvent | null
  active_segment: EventSegment | null
  active_device_id: string
  today_events: TimeEvent[]
  devices: Device[]
  recent_games: string[]
  recent_studies: string[]
}

export interface DayCutoffResetPayload {
  settled_day: string
  new_day: string
  settled_event?: TimeEvent
}

export interface IPhoneScreenTimeRequest {
  text: string
  device_name?: string
  day_date_override?: string
}

export interface IPhoneScreenTimeResponse {
  day_date: string
  active_sec: number
  parsed_label: string
}

export type ConnectionState = 'connecting' | 'live' | 'polling' | 'unauthorized' | 'offline'

export type DashboardTab = 'daily' | 'analytics'

export type EventFilterKey = 'all' | 'composite' | 'study' | 'game' | 'success' | 'failed'
