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
    <Modal title="导入 iPhone" onClose={onClose}>
      <textarea
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'今天, 12月2日\n4小时32分钟'}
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
          {submitting ? '导入中...' : '导入'}
        </button>
      </div>
    </Modal>
  )
}
