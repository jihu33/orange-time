import {
  BarChart3,
  Minimize2,
  Moon,
  MousePointerClick,
  RefreshCw,
  Settings,
  Sun,
} from 'lucide-react'
import type { Theme } from '../../../../shared/ui/theme'

interface HeaderBarProps {
  connected: boolean
  todayDate: string
  pendingSyncCount: number
  theme: Theme
  clickThrough: boolean
  showSettings: boolean
  onForceSync: () => void
  onToggleTheme: () => void
  onToggleClickThrough: () => void
  onOpenDashboard: () => void
  onToggleSettings: () => void
  onCollapse: () => void
}

export function HeaderBar({
  connected,
  todayDate,
  pendingSyncCount,
  theme,
  clickThrough,
  showSettings,
  onForceSync,
  onToggleTheme,
  onToggleClickThrough,
  onOpenDashboard,
  onToggleSettings,
  onCollapse,
}: HeaderBarProps) {
  const shortDate = todayDate.length >= 10 ? todayDate.slice(5) : todayDate

  return (
    <div className="wails-drag px-3.5 py-2.5 flex items-center justify-between border-b border-line bg-subtle">
      <div className="flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${connected ? 'bg-success-text' : 'bg-brand'}`}
          title={connected ? '在线' : '离线'}
        />
        <span className="text-[11px] text-ink-secondary font-mono">{shortDate}</span>
        {pendingSyncCount > 0 && (
          <button
            onClick={onForceSync}
            className="wails-nodrag inline-flex items-center gap-0.5 text-[11px] text-brand-text hover:opacity-80 font-mono"
            title="同步离线记录"
          >
            <RefreshCw className="w-3 h-3" /> {pendingSyncCount}
          </button>
        )}
      </div>

      <div className="wails-nodrag flex items-center gap-1">
        <button
          onClick={onToggleTheme}
          className="ot-icon-btn p-1.5 rounded-lg"
          title={theme === 'light' ? '暗色' : '明亮'}
        >
          <span key={theme} className="inline-flex ot-icon-pop">
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-brand-text" />}
          </span>
        </button>
        <button
          onClick={onToggleClickThrough}
          className={`p-1.5 rounded-lg ${clickThrough ? 'ot-icon-btn-active' : 'ot-icon-btn'}`}
          title="鼠标穿透"
        >
          <MousePointerClick className="w-3.5 h-3.5" />
        </button>
        <button onClick={onOpenDashboard} className="ot-icon-btn p-1.5 rounded-lg" title="Web 看板">
          <BarChart3 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onToggleSettings}
          className={`p-1.5 rounded-lg ${showSettings ? 'ot-icon-btn-active' : 'ot-icon-btn'}`}
          title="设置"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
        <button onClick={onCollapse} className="ot-icon-btn p-1.5 rounded-lg" title="迷你胶囊">
          <Minimize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )
}
