import { useEffect, useState } from 'react'
import { CheckCircle2, Clock, KeyRound, Settings, ShieldAlert, X } from 'lucide-react'
import { getStoredToken, saveServerSettings } from '../api/client'
import type { AppSettings } from '../types'

interface SettingsModalProps {
  open: boolean
  initialSettings: AppSettings
  onClose: () => void
  onSavedSettings: () => void
  onUpdateToken: (token: string) => void
}

export function SettingsModal({
  open,
  initialSettings,
  onClose,
  onSavedSettings,
  onUpdateToken,
}: SettingsModalProps) {
  const [cutoffHour, setCutoffHour] = useState(initialSettings.cutoff_hour)
  const [cutoffMinute, setCutoffMinute] = useState(initialSettings.cutoff_minute)
  const [idleMinutes, setIdleMinutes] = useState(initialSettings.idle_timeout_minutes)
  const [apiToken, setApiToken] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedToast, setSavedToast] = useState(false)

  useEffect(() => {
    if (open) {
      setCutoffHour(initialSettings.cutoff_hour ?? 4)
      setCutoffMinute(initialSettings.cutoff_minute ?? 0)
      setIdleMinutes(initialSettings.idle_timeout_minutes ?? 15)
      setApiToken(getStoredToken())
      setError(null)
      setSavedToast(false)
    }
  }, [open, initialSettings])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setError(null)
    setSavedToast(false)

    try {
      const prevToken = getStoredToken()
      if (apiToken.trim() !== prevToken) {
        onUpdateToken(apiToken.trim())
      }
      await saveServerSettings({
        cutoff_hour: Number(cutoffHour),
        cutoff_minute: Number(cutoffMinute),
        idle_timeout_minutes: Number(idleMinutes),
      })
      setSavedToast(true)
      onSavedSettings()
      window.setTimeout(() => {
        onClose()
      }, 650)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存设置失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs ot-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="ot-card ot-modal-panel w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-brand-soft text-brand-text flex items-center justify-center">
              <Settings className="w-4 h-4" />
            </div>
            <div>
              <h2 id="settings-modal-title" className="text-sm font-bold text-ink">
                全局作息与自律规则设置
              </h2>
              <p className="text-[11px] text-ink-secondary">
                保存后实时同步至服务端调度器与所有在线桌面客户端
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="ot-icon-btn p-1.5 rounded-lg"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Strict Daily Cutoff */}
          <div className="rounded-xl bg-subtle/75 border border-line p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Clock className="w-3.5 h-3.5 text-brand-text" />
              每日作息分界点（到点严格一刀切）
            </div>
            <p className="text-[11px] text-ink-secondary leading-relaxed">
              到达该时刻立即截断正在运行的计时切片，按当时「学习 ≥ 游戏」严格盖章成败并开启新一日（倒逼不熬夜拖延）。
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] text-ink-muted mb-1">小时 (0 - 23)</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={cutoffHour}
                  onChange={(e) => setCutoffHour(Number(e.target.value))}
                  className="ot-input px-3 py-1.5 rounded-xl text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-ink-muted mb-1">分钟 (0 - 59)</label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={cutoffMinute}
                  onChange={(e) => setCutoffMinute(Number(e.target.value))}
                  className="ot-input px-3 py-1.5 rounded-xl text-xs font-mono"
                />
              </div>
            </div>
          </div>

          {/* 4D Anti-AFK Idle Timeout */}
          <div className="rounded-xl bg-subtle/75 border border-line p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <ShieldAlert className="w-3.5 h-3.5 text-brand-text" />
              四维智能防挂机自动暂停阈值（分钟）
            </div>
            <p className="text-[11px] text-ink-secondary leading-relaxed">
              连续无键鼠、无手柄、无系统音频且无视频防息屏达到阈值后，自动暂停事件并回拨剔除挂机时长。
            </p>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={120}
                value={idleMinutes}
                onChange={(e) => setIdleMinutes(Number(e.target.value))}
                className="ot-input px-3 py-1.5 rounded-xl text-xs font-mono max-w-[110px]"
              />
              <div className="flex gap-1">
                {[10, 15, 20, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setIdleMinutes(m)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono ${
                      idleMinutes === m ? 'ot-btn-outline' : 'ot-btn-secondary'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Browser API Token */}
          <div className="rounded-xl bg-subtle/75 border border-line p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <KeyRound className="w-3.5 h-3.5 text-brand-text" />
              浏览器访问 Token（可选）
            </div>
            <input
              type="password"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
              placeholder="若服务端配置了 API_TOKEN 则填写，留空表示无鉴权"
              className="ot-input px-3 py-1.5 rounded-xl text-xs font-mono"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-danger-soft border border-danger-border px-3 py-2 text-xs text-danger-text">
              {error}
            </div>
          )}

          {savedToast && (
            <div className="rounded-xl bg-success-soft border border-success-border px-3 py-2 text-xs text-success-text flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>全局规则已更新并广播至所有客户端</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="ot-btn-secondary px-3.5 py-2 rounded-xl text-xs font-medium"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="ot-btn-primary px-4 py-2 rounded-xl text-xs"
            >
              {saving ? '保存中...' : '保存全局规则'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
