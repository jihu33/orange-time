import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { bridge } from '../api/bridge'
import type { ClientConfig, Phase, ServerStatusResult } from '../types'

interface SettingsPanelProps {
  initialConfig: ClientConfig
  busy: boolean
  onSave: (cfg: ClientConfig) => Promise<void>
  onCancel: () => void
}

export function SettingsPanel({ initialConfig, busy, onSave, onCancel }: SettingsPanelProps) {
  const [draft, setDraft] = useState<ClientConfig>({ ...initialConfig })
  const [checking, setChecking] = useState(false)
  const [status, setStatus] = useState<ServerStatusResult | null>(null)

  async function handleCheckServer() {
    if (checking) return
    setChecking(true)
    setStatus(null)
    try {
      setStatus(await bridge.checkServerStatus(draft.server_url, draft.api_token))
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
      <div className="font-semibold text-ink">客户端设置</div>
      <label className="block space-y-1">
        <span className="text-ink-secondary">本机名称</span>
        <input
          className="ot-input px-2.5 py-1.5 rounded-lg"
          value={draft.device_name}
          onChange={(e) => setDraft({ ...draft, device_name: e.target.value })}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-ink-secondary">服务器地址</span>
        <input
          className="ot-input px-2.5 py-1.5 rounded-lg font-mono text-[11px]"
          value={draft.server_url}
          onChange={(e) => {
            setDraft({ ...draft, server_url: e.target.value })
            setStatus(null)
          }}
          placeholder="http://192.168.1.100:9003"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-ink-secondary">API Token（可选）</span>
        <input
          type="password"
          className="ot-input px-2.5 py-1.5 rounded-lg font-mono text-[11px]"
          value={draft.api_token}
          onChange={(e) => {
            setDraft({ ...draft, api_token: e.target.value })
            setStatus(null)
          }}
        />
      </label>
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={handleCheckServer}
          disabled={checking}
          className="ot-btn-outline w-full py-1.5 px-3 rounded-lg text-xs flex items-center justify-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          {checking ? '正在检测服务器状态...' : '检测服务器状态'}
        </button>
        {status && (
          <div
            className={`px-2.5 py-1.5 rounded-lg text-[11px] border ${
              status.ok
                ? 'bg-success-soft border-success-border text-success-text'
                : status.reachable
                  ? 'bg-warning-soft border-warning-border text-warning-text'
                  : 'bg-danger-soft border-danger-border text-danger-text'
            }`}
          >
            {status.message}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between pt-1">
        <span className="text-ink-secondary">默认事件类型</span>
        <div className="ot-segment-track flex gap-1 p-0.5 rounded-lg">
          {(['STUDY', 'GAME'] as Phase[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setDraft({ ...draft, default_phase: p })}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                draft.default_phase === p ? 'ot-segment-tab-active' : 'ot-segment-tab'
              }`}
            >
              {p === 'STUDY' ? '学习' : '游戏'}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between py-0.5">
        <span className="text-ink-secondary">开机自动启动</span>
        <button
          type="button"
          role="switch"
          aria-checked={draft.auto_start}
          onClick={() => setDraft({ ...draft, auto_start: !draft.auto_start })}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ${
            draft.auto_start ? 'bg-brand' : 'bg-line-strong'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
              draft.auto_start ? 'translate-x-4.5' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
      <div className="p-2 rounded-lg bg-subtle border border-line text-[11px] text-ink-secondary space-y-0.5">
        <div>
          作息分界点：{String(draft.cutoff_hour).padStart(2, '0')}:
          {String(draft.cutoff_minute).padStart(2, '0')}（严格一刀切，可在 Web 看板修改）
        </div>
        <div>防挂机自动暂停：{draft.idle_timeout_minutes} 分钟无键鼠手柄且无音视频</div>
      </div>
      <div className="flex gap-2 pt-1">
        <button onClick={() => onSave(draft)} disabled={busy} className="ot-btn-primary flex-1 py-2 rounded-xl shadow-sm">
          保存设置
        </button>
        <button onClick={onCancel} className="ot-btn-secondary px-3.5 py-2 rounded-xl">
          取消
        </button>
      </div>
    </div>
  )
}
