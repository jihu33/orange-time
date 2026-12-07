import { useState } from 'react'
import { ArrowRight, KeyRound } from 'lucide-react'

interface AuthGateCardProps {
  onSubmitToken: (token: string) => void
}

export function AuthGateCard({ onSubmitToken }: AuthGateCardProps) {
  const [token, setToken] = useState('')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token.trim()) return
    onSubmitToken(token.trim())
  }

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4">
      <div className="ot-card max-w-md w-full rounded-2xl p-6 shadow-xl space-y-5 ot-view-enter">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-brand-soft border border-brand-border text-brand-text flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-ink">连接 Orange-Time 时间账本</h1>
            <p className="text-xs text-ink-secondary">
              当前家庭服务器已开启 <code className="font-mono">API_TOKEN</code> 保护
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-ink-secondary">
              请输入访问令牌 (API Token)
            </label>
            <input
              type="password"
              autoFocus
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="粘贴与桌面客户端一致的 API_TOKEN"
              className="ot-input px-3.5 py-2.5 rounded-xl text-xs font-mono"
            />
          </div>

          <button
            type="submit"
            disabled={!token.trim()}
            className="ot-btn-primary w-full py-2.5 rounded-xl text-xs inline-flex items-center justify-center gap-1.5"
          >
            验证并进入账本
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <p className="text-[11px] text-ink-muted leading-relaxed">
          小提示：从桌面悬浮计时器右上角点击「Web 看板」图标打开浏览器时，会自动携带并保存 Token，无需手动输入。
        </p>
      </div>
    </div>
  )
}
