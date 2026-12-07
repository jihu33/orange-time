import { useState } from 'react'
import { Loader2, Power, Server, Sparkles } from 'lucide-react'

interface OnboardingViewProps {
  defaultAutoStart: boolean
  onComplete: (autoStart: boolean, allowLAN: boolean, port: string) => Promise<void>
}

export function OnboardingView({ defaultAutoStart, onComplete }: OnboardingViewProps) {
  const [autoStart, setAutoStart] = useState(defaultAutoStart)
  const [allowLAN, setAllowLAN] = useState(false)
  const [port, setPort] = useState('9003')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  async function handleSubmit() {
    if (submitting) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      await onComplete(autoStart, allowLAN, port.trim() || '9003')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
      setSubmitting(false)
    }
  }

  return (
    <div
      className="h-full w-full flex flex-col rounded-2xl bg-base border border-line shadow-lg overflow-hidden text-ink"
      style={{ '--wails-draggable': 'drag' } as React.CSSProperties}
    >
      <div className="px-5 pt-7 pb-4 text-center space-y-2">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-white font-bold text-xl flex items-center justify-center shadow-sm">
          OT
        </div>
        <h1 className="text-base font-bold tracking-tight">欢迎使用 Orange-Time</h1>
        <p className="text-xs text-ink-secondary leading-relaxed">
          已内置本地服务端，确认以下偏好后即可开箱即用。
        </p>
      </div>

      <div
        className="flex-1 px-5 py-2 space-y-3 overflow-y-auto"
        style={{ '--wails-draggable': 'no-drag' } as React.CSSProperties}
      >
        <div className="rounded-xl bg-surface border border-line p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Power className="w-4 h-4 text-brand mt-0.5 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-ink">开机自动启动</div>
              <div className="text-[11px] text-ink-muted">同时后台启动本地服务端与桌面挂件</div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoStart}
            aria-label="开机自动启动"
            onClick={() => setAutoStart((v) => !v)}
            className="ot-switch shrink-0"
          >
            <span className="ot-switch-thumb" />
          </button>
        </div>

        <div className="rounded-xl bg-surface border border-line p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Server className="w-4 h-4 text-brand mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-ink">允许局域网设备访问</div>
                <div className="text-[11px] text-ink-muted">
                  默认仅本机访问；开启后可供 iPhone 快捷指令同步
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allowLAN}
              aria-label="允许局域网设备访问"
              onClick={() => setAllowLAN((v) => !v)}
              className="ot-switch shrink-0"
            >
              <span className="ot-switch-thumb" />
            </button>
          </div>

          <div className="flex items-center justify-between pt-2.5 border-t border-line/70">
            <span className="text-[11px] text-ink-secondary">本地服务端口</span>
            <input
              type="text"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              className="ot-input w-20 px-2 py-1 rounded-lg text-xs font-mono text-center"
            />
          </div>
        </div>

        <div className="rounded-xl bg-brand-soft/60 border border-brand-border/60 px-3.5 py-2.5 flex items-center gap-2 text-[11px] text-brand-text">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>默认连接 127.0.0.1:{port || '9003'} · 每日 00:00 切日</span>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-[11px] text-danger">
            {errorMsg}
          </div>
        )}
      </div>

      <div
        className="px-5 py-4"
        style={{ '--wails-draggable': 'no-drag' } as React.CSSProperties}
      >
        <button
          type="button"
          disabled={submitting}
          onClick={handleSubmit}
          className="w-full ot-btn-primary py-2.5 rounded-xl text-xs font-semibold shadow-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {submitting ? '正在初始化本地服务...' : '完成配置并开始使用'}
        </button>
      </div>
    </div>
  )
}
