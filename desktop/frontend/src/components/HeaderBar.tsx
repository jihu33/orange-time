import {
  BarChart3,
  Minimize2,
  Moon,
  MousePointerClick,
  Settings,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react'
import type { Theme } from '../../../../shared/ui/theme'

interface HeaderBarProps {
  connected: boolean
  todayDate: string
  theme: Theme
  clickThrough: boolean
  showSettings: boolean
  onToggleTheme: () => void
  onToggleClickThrough: () => void
  onOpenDashboard: () => void
  onToggleSettings: () => void
  onCollapse: () => void
}

export function HeaderBar({
  connected,
  todayDate,
  theme,
  clickThrough,
  showSettings,
  onToggleTheme,
  onToggleClickThrough,
  onOpenDashboard,
  onToggleSettings,
  onCollapse,
}: HeaderBarProps) {
  return (
    <div className="wails-drag px-3.5 py-2.5 flex items-center justify-between border-b border-line bg-subtle">
      <div className="flex items-center gap-2">
        {connected ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-success-soft text-success-text border border-success-border">
            <Wifi className="w-3 h-3" /> 在线互斥
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-brand-soft text-brand-text border border-brand-border">
            <WifiOff className="w-3 h-3" /> 外出纯学习
          </span>
        )}
        <span className="text-[11px] text-ink-secondary font-mono">{todayDate}</span>
      </div>

      <div className="wails-nodrag flex items-center gap-1">
        <button
          onClick={onToggleTheme}
          className="ot-icon-btn p-1.5 rounded-lg"
          title={theme === 'light' ? '切换到暗色模式' : '切换到明亮模式'}
        >
          <span key={theme} className="inline-flex ot-icon-pop">
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-brand-text" />}
          </span>
        </button>
        <button
          onClick={onToggleClickThrough}
          className={`p-1.5 rounded-lg ${clickThrough ? 'ot-icon-btn-active' : 'ot-icon-btn'}`}
          title="切换鼠标穿透（游戏防误触，可从托盘关闭）"
        >
          <MousePointerClick className="w-3.5 h-3.5" />
        </button>
        <button onClick={onOpenDashboard} className="ot-icon-btn p-1.5 rounded-lg" title="打开 Web 每日统计看板">
          <BarChart3 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onToggleSettings}
          className={`p-1.5 rounded-lg ${showSettings ? 'ot-icon-btn-active' : 'ot-icon-btn'}`}
          title="设置"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
        <button onClick={onCollapse} className="ot-icon-btn p-1.5 rounded-lg" title="折叠为迷你胶囊">
          <Minimize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )
}
