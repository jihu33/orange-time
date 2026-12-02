import { useState } from 'react'
import { Modal } from './Modal'

interface IPhoneImportModalProps {
  onClose: () => void
  onSubmit: (text: string) => Promise<void>
}

export function IPhoneImportModal({ onClose, onSubmit }: IPhoneImportModalProps) {
  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleConfirm() {
    if (!text.trim() || submitting) return
    setSubmitting(true)
    try {
      await onSubmit(text)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal title="手动测试 / 补录 iPhone 屏幕使用时间" onClose={onClose}>
      <p className="text-xs text-ink-secondary">
        粘贴 iPhone 截屏提取的文字（支持“今天 / 昨天 / X月X日”及“4小时32分钟 / 4h 32m”格式），效果与 iPhone 快捷指令上传完全一致。
      </p>
      <textarea
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'屏幕使用时间\n今天, 12月2日\n4小时32分钟'}
        className="ot-input px-3 py-2 rounded-xl text-sm"
      />
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="ot-btn-secondary px-4 py-2 rounded-xl text-sm">
          取消
        </button>
        <button
          onClick={handleConfirm}
          disabled={submitting || !text.trim()}
          className="ot-btn-primary px-4 py-2 rounded-xl text-sm shadow-sm"
        >
          {submitting ? '解析中...' : '解析并入库'}
        </button>
      </div>
    </Modal>
  )
}
