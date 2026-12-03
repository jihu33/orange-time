import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { bridge } from '../api/bridge'
import type { ClientConfig, Phase, ServerStatusResult } from '../types'
import { SegmentedControl } from './SegmentedControl'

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
    <div className="flex-1 overflow-y-auto p-3.5 flex flex-col justify-between gap-3 text-xs">
      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-ink-secondary">名称</span>
          <input
            className="ot-input px-2.5 py-1.5 rounded-lg"
            value={draft.device_name}
            onChange={(e) => setDraft({ ...draft, device_name: e.target.value })}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-ink-secondary">服务器</span>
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
          <span className="text-ink-secondary">Token</span>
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
            {checking ? '连接中...' : '测试连接'}
          </button>
          {status && (
            <div
              className={`ot-slide-down px-2.5 py-1.5 rounded-lg text-[11px] border ${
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
          <span className="text-ink-secondary">默认</span>
          <SegmentedControl<Phase>
            size="sm"
            value={draft.default_phase}
            onChange={(p) => setDraft({ ...draft, default_phase: p })}
            options={[
              { value: 'STUDY', label: '学习' },
              { value: 'GAME', label: '游戏' },
            ]}
          />
        </div>
        <div className="flex items-center justify-between py-0.5">
          <span className="text-ink-secondary">开机自启</span>
          <button
            type="button"
            role="switch"
            aria-checked={draft.auto_start}
            onClick={() => setDraft({ ...draft, auto_start: !draft.auto_start })}
            className="ot-switch"
          >
            <span className="ot-switch-thumb" />
          </button>
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button onClick={() => onSave(draft)} disabled={busy} className="ot-btn-primary flex-1 py-2 rounded-xl shadow-sm">
          保存
        </button>
        <button onClick={onCancel} className="ot-btn-secondary px-3.5 py-2 rounded-xl">
          取消
        </button>
      </div>
    </div>
  )
}
