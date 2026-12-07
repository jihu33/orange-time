export type Phase = 'STUDY' | 'GAME'
export type EventStatus = 'RUNNING' | 'PAUSED_RELAY' | 'SUCCESS' | 'FAILED'
export type OSType = 'windows' | 'macos' | 'ios'

export interface Device {
  id: string
  name: string
  os_type: OSType
  default_phase: Phase
  study_only_when_offline: boolean
  last_seen_at: string
}

export interface LogicalDay {
  day_date: string
  start_at: string
  end_at: string
  is_settled: boolean
  success_event_count: number
  failed_event_count: number
}

export interface DeviceDailyUsage {
  id: string
  day_date: string
  device_id: string
  device_name?: string
  os_type?: OSType
  active_sec: number
  source: string
  updated_at: string
}

export interface TimeEvent {
  id: string
  day_date: string
  game_title: string
  study_title: string
  total_game_sec: number
  total_study_sec: number
  status: EventStatus
  close_trigger?: string
  created_offline: boolean
  created_at: string
  closed_at?: string
}

export interface EventSegment {
  id: string
  event_id: string
  device_id: string
  device_name?: string
  phase: Phase
  start_at: string
  end_at?: string
  duration_sec: number
  stop_reason?: string
  synced?: boolean
}

export interface EventWithSegments {
  event: TimeEvent
  segments: EventSegment[]
}

export interface AppSettings {
  cutoff_hour: number
  cutoff_minute: number
  idle_timeout_minutes: number
}

export interface DailyReportResponse {
  day: LogicalDay
  usages: DeviceDailyUsage[]
  events: EventWithSegments[]
  settings: AppSettings
}

export interface CalendarDaySummary {
  day_date: string
  success_event_count: number
  failed_event_count: number
  total_study_sec: number
  total_game_sec: number
  total_device_sec: number
}

export interface ClientConfig {
  device_id: string
  device_name: string
  server_url: string
  api_token: string
  default_phase: Phase
  study_only_when_offline: boolean
  auto_start: boolean
  cutoff_hour: number
  cutoff_minute: number
  idle_timeout_minutes: number
  onboarding_completed?: boolean
}

export interface ServerStatusResult {
  ok: boolean
  reachable: boolean
  auth_ok: boolean
  latency_ms: number
  message: string
}

export interface ViewState {
  connected: boolean
  offline_study_only: boolean
  server_time_offset_ms: number
  config: ClientConfig
  today_date: string
  today_bg_active_sec: number
  pending_sync_count: number
  click_through: boolean
  active_event: TimeEvent | null
  active_segment: EventSegment | null
  active_device_id: string
  is_owned_by_me: boolean
  today_events: TimeEvent[]
  devices: Device[]
  recent_games: string[]
  recent_studies: string[]
  notice?: string
}
