import {
  BarChart3,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Moon,
  RefreshCw,
  Settings,
  Smartphone,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react'
import type { Theme } from '../../../../shared/ui/theme'
import type { AppSettings, ConnectionState, DashboardTab } from '../types'
import {
  computeSecondsUntilCutoff,
  formatCutoffClock,
  formatDateWithWeekday,
  formatDurationSmart,
  shiftLogicalDate,
} from '../utils/ledger'
import { SegmentedTabs } from './SegmentedTabs'

interface LedgerHeaderProps {
  connection: ConnectionState
  tab: DashboardTab
  selectedDate: string
  todayDate: string
  isDaySettled?: boolean
  settings: AppSettings
  syncedNowMs: number
  theme: Theme
  refreshing: boolean
  onChangeTab: (tab: DashboardTab) => void
  onSelectDate: (date: string) => void
  onOpenIPhoneSync: () => void
  onOpenSettings: () => void
  onRefresh: () => void
  onToggleTheme: () => void
}

export function LedgerHeader({
  connection,
  tab,
  selectedDate,
  todayDate,
  isDaySettled,
  settings,
  syncedNowMs,
  theme,
  refreshing,
  onChangeTab,
  onSelectDate,
  onOpenIPhoneSync,
  onOpenSettings,
  onRefresh,
  onToggleTheme,
}: LedgerHeaderProps) {
  const isToday = Boolean(selectedDate && todayDate && selectedDate === todayDate)
  const canGoNext = Boolean(selectedDate && todayDate && selectedDate < todayDate)
  const dateInfo = selectedDate ? formatDateWithWeekday(selectedDate) : null
  const cutoffClock = formatCutoffClock(settings)
  const secUntilCutoff = computeSecondsUntilCutoff(syncedNowMs, settings)
  const isCutoffSoon = secUntilCutoff > 0 && secUntilCutoff <= 2 * 3600

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-base/85 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Brand & Connection Status */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand text-brand-fg flex items-center justify-center shadow-xs font-bold text-sm select-none">
              🍊
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-ink">Orange-Time</span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                    connection === 'live'
                      ? 'bg-success-soft text-success-text border-success-border'
                      : connection === 'polling' || connection === 'connecting'
                        ? 'bg-brand-soft text-brand-text border-brand-border'
                        : 'bg-danger-soft text-danger-text border-danger-border'
                  }`}
                >
                  {connection === 'live' ? (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-current ot-live-dot" />
                      实时同步
                    </>
                  ) : connection === 'polling' || connection === 'connecting' ? (
                    <>
                      <Wifi className="w-3 h-3" />
                      在线
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3 h-3" />
                      离线
                    </>
                  )}
                </span>
              </div>
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-ink-secondary">
                <span>1:1 自律对冲与全设备时间账本</span>
                <span className="text-ink-muted">·</span>
                <span
                  className={`inline-flex items-center gap-1 font-mono ${
                    isCutoffSoon ? 'text-warning-text font-semibold' : 'text-ink-secondary'
                  }`}
                  title={`每日 ${cutoffClock} 执行严格一刀切封账结算`}
                >
                  <Clock className="w-3 h-3" />
                  距 {cutoffClock} 封账 {formatDurationSmart(secUntilCutoff)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Center Navigation: View Switcher & Date Navigator */}
        <div className="flex flex-wrap items-center gap-2.5 order-3 lg:order-2 w-full lg:w-auto justify-between lg:justify-center">
          <SegmentedTabs<DashboardTab>
            value={tab}
            onChange={onChangeTab}
            options={[
              {
                value: 'daily',
                label: (
                  <>
                    <BookOpenCheck className="w-3.5 h-3.5" />
                    每日账本
                  </>
                ),
              },
              {
                value: 'analytics',
                label: (
                  <>
                    <BarChart3 className="w-3.5 h-3.5" />
                    趋势与日历
                  </>
                ),
              },
            ]}
          />

          {selectedDate && (
            <div className="flex items-center gap-1 bg-surface border border-line rounded-xl p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => onSelectDate(shiftLogicalDate(selectedDate, -1))}
                className="ot-icon-btn p-1.5 rounded-lg"
                title="前一个作息日 (←)"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="px-2.5 py-0.5 flex items-center gap-2 text-xs">
                <span className="font-semibold text-ink font-mono">{selectedDate}</span>
                {dateInfo && <span className="text-ink-secondary hidden sm:inline">{dateInfo.weekday}</span>}
                {isToday ? (
                  <span className="px-1.5 py-0.5 rounded-md bg-brand-soft text-brand-text border border-brand-border text-[10px] font-semibold">
                    今日
                  </span>
                ) : isDaySettled ? (
                  <span className="px-1.5 py-0.5 rounded-md bg-subtle text-ink-secondary border border-line text-[10px] font-medium">
                    已封账
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                disabled={!canGoNext}
                onClick={() => canGoNext && onSelectDate(shiftLogicalDate(selectedDate, 1))}
                className={`p-1.5 rounded-lg ${
                  canGoNext ? 'ot-icon-btn' : 'text-ink-muted/40 cursor-not-allowed'
                }`}
                title="后一个作息日 (→)"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {!isToday && todayDate && (
                <button
                  type="button"
                  onClick={() => onSelectDate(todayDate)}
                  className="ot-btn-outline px-2 py-1 rounded-lg text-[11px] ml-0.5"
                >
                  回今日
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right Utility Actions */}
        <div className="flex items-center gap-1.5 order-2 lg:order-3">
          <button
            type="button"
            onClick={onOpenIPhoneSync}
            className="ot-btn-secondary px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5"
            title="同步或补录 iPhone 屏幕使用时间"
          >
            <Smartphone className="w-3.5 h-3.5 text-device-ios" />
            <span className="hidden sm:inline">iPhone 同步</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            className="ot-icon-btn p-2 rounded-xl"
            title="立即刷新数据"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-brand-text' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="ot-icon-btn p-2 rounded-xl"
            title="作息分界点与防挂机规则设置"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="ot-icon-btn p-2 rounded-xl"
            title={theme === 'light' ? '切换至暗色模式' : '切换至明亮模式'}
          >
            <span key={theme} className="inline-flex ot-icon-pop">
              {theme === 'light' ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4 text-brand-text" />
              )}
            </span>
          </button>
        </div>
      </div>
    </header>
  )
}
