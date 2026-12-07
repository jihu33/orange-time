import { useEffect, useState } from 'react'
import { Download, Loader2, Sparkles, X } from 'lucide-react'
import { bridge, type UpdateInfo, type UpdateProgress } from '../api/bridge'

interface UpdatePromptProps {
  info: UpdateInfo
  onDismiss: () => void
}

export function UpdatePrompt({ info, onDismiss }: UpdatePromptProps) {
  const [updating, setUpdating] = useState(false)
  const [progress, setProgress] = useState<UpdateProgress | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    return bridge.subscribeUpdateProgress((ev) => {
      setProgress(ev)
    })
  }, [])

  async function handleConfirm() {
    if (updating) return
    setErrorMsg(null)
    setUpdating(true)
    setProgress({ stage: 'downloading', percent: 0, message: '正在连接下载源...' })
    try {
      await bridge.applyUpdate()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
      setUpdating(false)
      setProgress(null)
    }
  }

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4 rounded-2xl"
      style={{ '--wails-draggable': 'no-drag' } as React.CSSProperties}
    >
      <div className="w-full rounded-2xl bg-surface border border-line shadow-xl p-4 space-y-3 text-ink">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-ink">发现新版本</div>
              <div className="text-[11px] font-mono text-ink-secondary">
                {info.current_version} → <span className="text-brand font-semibold">{info.latest_version}</span>
              </div>
            </div>
          </div>
          {!updating && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="关闭"
              className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {info.release_notes && !updating && (
          <div className="max-h-32 overflow-y-auto rounded-xl bg-subtle/70 border border-line/70 px-3 py-2 text-[11px] text-ink-secondary whitespace-pre-wrap leading-relaxed">
            {info.release_notes}
          </div>
        )}

        {updating && progress && (
          <div className="space-y-1.5 py-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-ink-secondary">
                <Loader2 className="w-3.5 h-3.5 text-brand animate-spin" />
                {progress.message}
              </span>
              <span className="font-mono text-brand">{progress.percent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-subtle overflow-hidden">
              <div
                className="h-full bg-brand rounded-full transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(4, progress.percent))}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-danger/30 bg-danger/10 px-2.5 py-2 text-[11px] text-danger break-all">
            {errorMsg}
          </div>
        )}

        {!updating && (
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onDismiss}
              className="ot-btn-secondary px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
            >
              稍后
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="ot-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              立即更新
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
