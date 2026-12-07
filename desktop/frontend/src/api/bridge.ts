import { Call, Events } from '@wailsio/runtime'
import type { ClientConfig, Phase, ServerStatusResult, ViewState } from '../types'

export interface UpdateInfo {
  current_version: string
  latest_version: string
  release_notes: string
  release_url: string
  asset_name?: string
  asset_url?: string
}

export interface UpdateProgress {
  stage: 'downloading' | 'applying' | 'done'
  percent: number
  message: string
}

const SERVICE_PREFIX = 'orange-time/desktop/internal/appservice.TimerService.'

function isWailsEnv(): boolean {
  if (typeof window === 'undefined') return false
  if (new URLSearchParams(window.location.search).get('preview') === '1') return false
  return Boolean((window as unknown as Record<string, unknown>)._wails)
}

export const bridge = {
  async getViewState(): Promise<ViewState> {
    if (!isWailsEnv()) {
      return mockViewState()
    }
    return await Call.ByName(SERVICE_PREFIX + 'GetViewState')
  },

  async startEvent(phase: Phase, gameTitle: string, studyTitle: string): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'StartEvent', phase, gameTitle, studyTitle)
  },

  async relayEvent(eventId: string, phase: Phase, gameTitle: string, studyTitle: string): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'RelayEvent', eventId, phase, gameTitle, studyTitle)
  },

  async pauseEvent(): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'PauseEvent')
  },

  async finishEvent(): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'FinishEvent')
  },

  async updateConfig(cfg: ClientConfig): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'UpdateConfig', cfg)
  },

  async completeOnboarding(autoStart: boolean, allowLAN: boolean, port: string): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'CompleteOnboarding', autoStart, allowLAN, port)
  },

  async setClickThrough(enabled: boolean): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'SetClickThrough', enabled)
  },

  async setCompactMode(compact: boolean): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'SetCompactMode', compact)
  },

  async checkServerStatus(serverUrl: string, apiToken: string): Promise<ServerStatusResult> {
    if (!isWailsEnv()) {
      return { ok: true, reachable: true, auth_ok: true, latency_ms: 12, message: '预览模式：连接正常 (12ms)' }
    }
    return await Call.ByName(SERVICE_PREFIX + 'CheckServerStatus', serverUrl, apiToken)
  },

  async clearNotice(): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'ClearNotice')
  },

  async forceSyncNow(): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'ForceSyncNow')
  },

  async openDashboard(): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'OpenDashboard')
  },

  async getAvailableUpdate(): Promise<UpdateInfo | null> {
    if (!isWailsEnv()) return null
    return await Call.ByName(SERVICE_PREFIX + 'GetAvailableUpdate')
  },

  async applyUpdate(): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'ApplyUpdate')
  },

  async dismissUpdate(): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'DismissUpdate')
  },

  subscribeUpdateAvailable(handler: (info: UpdateInfo) => void): () => void {
    if (!isWailsEnv()) return () => {}
    return Events.On('orangetime:update-available', (ev: { data?: UpdateInfo }) => {
      if (ev?.data) handler(ev.data)
    })
  },

  subscribeUpdateProgress(handler: (ev: UpdateProgress) => void): () => void {
    if (!isWailsEnv()) return () => {}
    return Events.On('orangetime:update-progress', (ev: { data?: UpdateProgress }) => {
      if (ev?.data) handler(ev.data)
    })
  },

  subscribeState(cb: (state: ViewState) => void): () => void {
    if (!isWailsEnv()) {
      return () => {}
    }
    return Events.On('orangetime:state', (ev: { data?: ViewState[] | ViewState }) => {
      const payload = Array.isArray(ev?.data) ? ev.data[0] : ev?.data
      if (payload) {
        cb(payload)
      }
    })
  },
}

function mockViewState(): ViewState {
  return {
    connected: true,
    offline_study_only: false,
    server_time_offset_ms: 0,
    config: {
      device_id: 'preview-pc',
      device_name: 'Win11-预览机',
      server_url: 'http://127.0.0.1:9003',
      api_token: '',
      default_phase: 'STUDY',
      study_only_when_offline: true,
      auto_start: true,
      cutoff_hour: 0,
      cutoff_minute: 0,
      idle_timeout_minutes: 15,
    },
    today_date: new Date().toISOString().slice(0, 10),
    today_bg_active_sec: 7540,
    pending_sync_count: 0,
    click_through: false,
    active_event: null,
    active_segment: null,
    active_device_id: '',
    is_owned_by_me: false,
    today_events: [],
    devices: [],
    recent_games: ['CS2', '黑神话：悟空', '文明6'],
    recent_studies: ['Go 并发编程', '算法刷题', '论文阅读'],
  }
}
