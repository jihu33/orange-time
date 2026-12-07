import { useEffect, useState } from 'react'
import { Check, CheckCircle2, Copy, Smartphone, X } from 'lucide-react'
import { getStoredToken, submitIPhoneScreenTime } from '../api/client'
import { SegmentedTabs } from './SegmentedTabs'

interface IPhoneSyncModalProps {
  open: boolean
  defaultDate: string
  onClose: () => void
  onSynced: (syncedDate: string) => void
}

type SyncTab = 'manual' | 'shortcut'

const DATE_TOKEN_RE =
  /(?:\d{4}-\d{2}-\d{2}|\d{1,2}\s*月\s*\d{1,2}\s*日|今天|昨天|前天|\b(?:today|yesterday|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\b)/i

export function IPhoneSyncModal({
  open,
  defaultDate,
  onClose,
  onSynced,
}: IPhoneSyncModalProps) {
  const [tab, setTab] = useState<SyncTab>('manual')
  const [autoDate, setAutoDate] = useState(true)
  const [targetDate, setTargetDate] = useState(defaultDate)
  const [textInput, setTextInput] = useState('')
  const [deviceName, setDeviceName] = useState('iPhone')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (open) {
      setTargetDate(defaultDate)
      setAutoDate(true)
      setError(null)
      setSuccessMsg(null)
    }
  }, [open, defaultDate])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const endpointUrl = `${window.location.origin}/api/v1/iphone/screentime`
  const hasToken = Boolean(getStoredToken())
  const textHasDateHint = DATE_TOKEN_RE.test(textInput)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = textInput.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    setError(null)
    setSuccessMsg(null)
    try {
      // When autoDate is enabled and pasted OCR text contains a date ("12月5日 星期六", "昨天", etc.),
      // let the backend parser resolve the exact screenshot date rather than overriding it.
      const overrideDate =
        autoDate && DATE_TOKEN_RE.test(trimmed)
          ? undefined
          : targetDate.trim() || undefined

      const res = await submitIPhoneScreenTime({
        text: trimmed,
        device_name: deviceName.trim() || 'iPhone',
        day_date_override: overrideDate,
      })
      setSuccessMsg(`已同步至 ${res.day_date}：${res.parsed_label}`)
      setTextInput('')
      onSynced(res.day_date)
    } catch (err) {
      setError(err instanceof Error ? err.message : '同步失败，请检查时长格式')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCopyEndpoint() {
    try {
      await navigator.clipboard.writeText(endpointUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore clipboard errors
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
        aria-labelledby="iphone-sync-title"
        className="ot-card ot-modal-panel w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-device-ios-soft text-device-ios flex items-center justify-center">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h2 id="iphone-sync-title" className="text-sm font-bold text-ink">
                iPhone 屏幕使用时间同步
              </h2>
              <p className="text-[11px] text-ink-secondary">
                同日多次同步自动覆盖更新，仅记入设备账本、不参与对冲成败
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

        <SegmentedTabs<SyncTab>
          value={tab}
          onChange={setTab}
          className="w-full"
          options={[
            { value: 'manual', label: '网页直接补录 / 粘贴' },
            { value: 'shortcut', label: 'iOS 快捷指令 3 步配置' },
          ]}
        />

        {tab === 'manual' ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-subtle/70 border border-line px-3 py-2 text-xs">
              <span className="text-ink-secondary">
                优先识别截屏文本中的日期（今天 / 昨天 / M月D日）
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoDate}
                onClick={() => setAutoDate((v) => !v)}
                className="ot-switch"
              >
                <span className="ot-switch-thumb" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-ink-secondary">
                  {autoDate && textHasDateHint ? '识别自文本（可关开关强制指定）' : '归属作息日'}
                </label>
                <input
                  type="date"
                  disabled={autoDate && textHasDateHint}
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className={`ot-input px-2.5 py-1.5 rounded-xl text-xs font-mono ${
                    autoDate && textHasDateHint ? 'opacity-55 cursor-not-allowed' : ''
                  }`}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-ink-secondary">
                  设备显示名称
                </label>
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="iPhone 14"
                  className="ot-input px-2.5 py-1.5 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-ink-secondary">
                屏幕使用时长或截屏提取文本
              </label>
              <textarea
                rows={3}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="可直接输入如：3小时23分钟 或 3h 23m，也可直接粘贴整段屏幕使用时间截屏 OCR 文字"
                className="ot-input px-3 py-2 rounded-xl text-xs resize-none"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {['1小时30分钟', '2小时45分钟', '3小时23分钟', '4小时15分钟'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTextInput(preset)}
                    className="ot-btn-secondary px-2 py-0.5 rounded-md text-[11px]"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-danger-soft border border-danger-border px-3 py-2 text-xs text-danger-text">
                {error}
              </div>
            )}

            {successMsg && (
              <div className="rounded-xl bg-success-soft border border-success-border px-3 py-2 text-xs text-success-text flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="ot-btn-secondary px-3.5 py-2 rounded-xl text-xs font-medium"
              >
                关闭
              </button>
              <button
                type="submit"
                disabled={!textInput.trim() || submitting}
                className="ot-btn-primary px-4 py-2 rounded-xl text-xs"
              >
                {submitting ? '同步中...' : '保存入库'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3 text-xs text-ink-secondary leading-relaxed">
            <div className="rounded-xl bg-subtle border border-line p-3 space-y-2">
              <div className="font-semibold text-ink">接口地址（POST JSON）</div>
              <div className="flex items-center gap-1.5">
                <code className="flex-1 bg-surface border border-line rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-ink truncate">
                  {endpointUrl}
                </code>
                <button
                  type="button"
                  onClick={handleCopyEndpoint}
                  className="ot-btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1 shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-success-text" /> 已复制
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> 复制
                    </>
                  )}
                </button>
              </div>
            </div>

            <ol className="list-decimal list-inside space-y-1.5 text-[11px]">
              <li>
                打开 iPhone「快捷指令」新建指令，开启 <strong className="text-ink">在共享表单中显示</strong>（仅接收图像）。
              </li>
              <li>
                添加动作 1：<strong className="text-ink">从图像中提取文本</strong>（输入选「快捷指令输入」）。
              </li>
              <li>
                添加动作 2：<strong className="text-ink">获取 URL 内容</strong>，方法选 <code className="font-mono text-ink">POST</code>，JSON 请求体填入 <code className="font-mono text-ink">text</code>（来自图像的文本）与 <code className="font-mono text-ink">device_name</code>（<code className="font-mono">iPhone</code>）。
                {hasToken && (
                  <span className="block mt-1 text-brand-text">
                    提示：当前服务端已开启 Token 鉴权，请在请求头加上 Authorization: Bearer &lt;你的Token&gt;。
                  </span>
                )}
              </li>
            </ol>

            <div className="rounded-xl bg-brand-soft/45 border border-brand-border/60 px-3 py-2 text-[11px] text-brand-text">
              无论截屏「今天」、「昨天」还是向左滑到更早的历史日期（如「12月5日 星期六」），服务端均会自动精准识别日期与总时长入库。
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
