import {
  AlertCircle,
  CheckCircle2,
  Gamepad2,
  Laptop,
  PauseCircle,
  Radio,
  Timer,
} from 'lucide-react'
import { formatHMS } from '../../../../shared/ui/format'
import type { LiveEventClock } from '../hooks/useLiveEventClock'
import type { AppSettings, Device, EventSegment, TimeEvent } from '../types'
import {
  formatCutoffClock,
  formatDurationSmart,
  formatRelativeAgo,
} from '../utils/ledger'

interface LiveSessionBannerProps {
  activeEvent: TimeEvent | null
  activeSegment: EventSegment | null
  activeDeviceID: string
  devices: Device[]
  liveClock: LiveEventClock
  settings: AppSettings
}

export function LiveSessionBanner({
  activeEvent,
  activeSegment,
  activeDeviceID,
  devices,
  liveClock,
  settings,
}: LiveSessionBannerProps) {
  const cutoffStr = formatCutoffClock(settings)
  const desktopDevices = devices.filter((d) => d.os_type !== 'ios')

  if (!activeEvent) {
    return (
      <div className="ot-card rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-ink-secondary">
          <span className="w-2 h-2 rounded-full bg-line-strong" />
          <span className="font-medium text-ink">当前无进行中的自律事件</span>
          <span className="hidden sm:inline text-ink-muted">·</span>
          <span className="hidden sm:inline text-ink-secondary">
            在任一电脑桌面挂件点击「开始」即可开启学习或游戏对冲契约
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {desktopDevices.slice(0, 3).map((d) => {
            const seenMs = new Date(d.last_seen_at).getTime()
            const isRecent = !Number.isNaN(seenMs) && liveClock.syncedNowMs - seenMs < 150_000
            return (
              <span
                key={d.id}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-subtle border border-line text-[11px] text-ink-secondary"
              >
                <Laptop className="w-3 h-3" />
                <span className="font-medium text-ink">{d.name}</span>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${isRecent ? 'bg-success-text' : 'bg-ink-muted/50'}`}
                />
                <span className="text-ink-muted">{formatRelativeAgo(d.last_seen_at, liveClock.syncedNowMs)}</span>
              </span>
            )
          })}
          <span className="text-[11px] font-mono text-ink-muted">
            作息分界 {cutoffStr}
          </span>
        </div>
      </div>
    )
  }

  const activeDeviceName =
    activeSegment?.device_name ||
    devices.find((d) => d.id === activeDeviceID)?.name ||
    activeDeviceID ||
    '桌面客户端'

  const isRunning = liveClock.isRunning && Boolean(activeSegment)
  const currentPhase = activeSegment?.phase
  const totalSec = Math.max(1, liveClock.studySec + liveClock.gameSec)
  const studyPct = Math.round((liveClock.studySec / totalSec) * 100)

  return (
    <section
      className={`rounded-2xl border p-4 sm:px-5 transition-all shadow-sm ${
        isRunning
          ? currentPhase === 'STUDY'
            ? 'bg-surface border-brand-border ring-1 ring-brand-soft'
            : 'bg-surface border-game-border ring-1 ring-game-soft'
          : 'bg-surface border-warning-border'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Active Event Identity & Device Lock */}
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {isRunning ? (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  currentPhase === 'STUDY'
                    ? 'bg-brand-soft text-brand-text border-brand-border'
                    : 'bg-game-soft text-game-text border-game-border'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-current ot-live-dot" />
                {currentPhase === 'STUDY' ? '实时学习计时中' : '实时游戏计时中'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning-soft text-warning-text border border-warning-border">
                <PauseCircle className="w-3.5 h-3.5" />
                事件挂起 · 等待任一电脑接力
              </span>
            )}

            {isRunning && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-subtle border border-line text-[11px] text-ink-secondary">
                <Radio className="w-3 h-3 text-brand-text" />
                互斥锁持有：<strong className="text-ink font-semibold">{activeDeviceName}</strong>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm sm:text-base font-bold text-ink">
            {activeEvent.study_title && (
              <span className="inline-flex items-center gap-1.5">
                <Timer className="w-4 h-4 text-brand" />
                {activeEvent.study_title}
              </span>
            )}
            {activeEvent.study_title && activeEvent.game_title && (
              <span className="text-ink-muted font-normal text-xs">⇄ 对冲</span>
            )}
            {activeEvent.game_title && (
              <span className="inline-flex items-center gap-1.5">
                <Gamepad2 className="w-4 h-4 text-game" />
                {activeEvent.game_title}
              </span>
            )}
            {!activeEvent.study_title && !activeEvent.game_title && <span>未命名自律事件</span>}
          </div>
        </div>

        {/* Center/Right: Live Clocks & Real-Time 1:1 Verdict Preview */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 sm:gap-5">
          <div className="flex items-center gap-4 bg-subtle border border-line rounded-xl px-3.5 py-2">
            <div>
              <div className="text-[10px] font-medium text-brand-text flex items-center gap-1">
                <Timer className="w-3 h-3" /> 本事件学习
              </div>
              <div className="font-mono text-lg sm:text-xl font-bold tabular-nums text-ink">
                {formatHMS(liveClock.studySec)}
              </div>
            </div>

            <div className="h-7 w-px bg-line" />

            <div>
              <div className="text-[10px] font-medium text-game-text flex items-center gap-1">
                <Gamepad2 className="w-3 h-3" /> 本事件游戏
              </div>
              <div className="font-mono text-lg sm:text-xl font-bold tabular-nums text-ink">
                {formatHMS(liveClock.gameSec)}
              </div>
            </div>
          </div>

          <div
            className={`rounded-xl px-3.5 py-2 border min-w-[180px] ${
              liveClock.isCompliantNow
                ? 'bg-success-soft border-success-border text-success-text'
                : 'bg-danger-soft border-danger-border text-danger-text'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold">
              {liveClock.isCompliantNow ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>对冲已达标 ✅</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>待还学习欠债</span>
                </>
              )}
            </div>
            <div className="text-[11px] font-mono mt-0.5">
              {liveClock.isCompliantNow
                ? `净顺差 +${formatDurationSmart(liveClock.netDeltaSec)}`
                : `还需学习 ${formatHMS(liveClock.debtSec)}`}
            </div>
          </div>
        </div>
      </div>

      {/* Live 1:1 Tug-of-War Thin Bar */}
      {(liveClock.studySec > 0 || liveClock.gameSec > 0) && (
        <div className="mt-3 pt-2.5 border-t border-line/70 flex items-center gap-3">
          <span className="text-[11px] font-mono text-brand-text shrink-0">学习 {studyPct}%</span>
          <div className="relative flex-1 h-2 rounded-full bg-game-soft overflow-hidden border border-line">
            <div
              className="h-full bg-brand transition-all duration-500"
              style={{ width: `${studyPct}%` }}
            />
            <div
              className="absolute top-0 bottom-0 left-1/2 w-0.5 bg-ink/40"
              title="1:1 对冲达标中线 (50%)"
            />
          </div>
          <span className="text-[11px] font-mono text-game-text shrink-0">
            游戏 {100 - studyPct}%
          </span>
        </div>
      )}
    </section>
  )
}
