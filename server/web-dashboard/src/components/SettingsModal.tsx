import { useState } from 'react'
import type { AppSettings } from '../../../../shared/ui/types'
import { Modal } from './Modal'

interface SettingsModalProps {
  initialSettings: AppSettings
  onClose: () => void
  onSave: (cfg: AppSettings) => Promise<void>
}

export function SettingsModal({ initialSettings, onClose, onSave }: SettingsModalProps) {
  const [draft, setDraft] = useState<AppSettings>({ ...initialSettings })
  const [saving, setSaving] = useState(false)

  async function handleSubmit() {
    if (saving) return
    setSaving(true)
    try {
      await onSave(draft)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="全局作息与防挂机规则" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label className="space-y-1">
          <span className="text-xs text-ink-secondary">每日分界小时 (0~23)</span>
          <input
            type="number"
            min={0}
            max={23}
            value={draft.cutoff_hour}
            onChange={(e) => setDraft({ ...draft, cutoff_hour: Number(e.target.value) })}
            className="ot-input px-3 py-2 rounded-xl"
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-ink-secondary">每日分界分钟 (0~59)</span>
          <input
            type="number"
            min={0}
            max={59}
            value={draft.cutoff_minute}
            onChange={(e) => setDraft({ ...draft, cutoff_minute: Number(e.target.value) })}
            className="ot-input px-3 py-2 rounded-xl"
          />
        </label>
      </div>
      <label className="block space-y-1 text-sm">
        <span className="text-xs text-ink-secondary">防挂机自动暂停阈值（推荐 15~20 分钟）</span>
        <input
          type="number"
          min={5}
          max={60}
          value={draft.idle_timeout_minutes}
          onChange={(e) => setDraft({ ...draft, idle_timeout_minutes: Number(e.target.value) })}
          className="ot-input px-3 py-2 rounded-xl"
        />
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onClose} className="ot-btn-secondary px-4 py-2 rounded-xl text-sm">
          取消
        </button>
        <button onClick={handleSubmit} disabled={saving} className="ot-btn-primary px-4 py-2 rounded-xl text-sm shadow-sm">
          {saving ? '保存中...' : '保存生效'}
        </button>
      </div>
    </Modal>
  )
}
