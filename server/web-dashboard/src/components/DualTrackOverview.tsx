import {
  CheckCircle2,
  Gamepad2,
  Laptop,
  Monitor,
  Scale,
  ShieldCheck,
  Smartphone,
  Timer,
  XCircle,
} from 'lucide-react'
import { formatHMChinese } from '../../../../shared/ui/format'
import type { LiveEventClock } from '../hooks/useLiveEventClock'
import type { DailyReportResponse, TimeEvent } from '../types'
import { formatDurationSmart, formatSignedDelta } from '../utils/ledger'

interface DualTrackOverviewProps {
  report: DailyReportResponse
  isViewingToday: boolean
  activeEvent: TimeEvent | null
  liveClock: LiveEventClock
  onOpenIPhoneSync: () => void
}

export function DualTrackOverview({
  report,
  isViewingToday,
  activeEvent,
  liveClock,
  onOpenIPhoneSync,
}: DualTrackOverviewProps) {
  // Compute Track B (Foreground Discipline Events) totals, incorporating live running seconds if active event belongs to this day
  let totalStudySec = 0
  let totalGameSec = 0
  let successCount = 0
  let failedCount = 0
  let activeCount = 0

  for (const item of report.events) {
    const ev = item.event
    const isLiveThisEvent = isViewingToday && activeEvent && activeEvent.id === ev.id
    const studySec = isLiveThisEvent ? liveClock.studySec : ev.total_study_sec
    const gameSec = isLiveThisEvent ? liveClock.gameSec : ev.total_game_sec
    totalStudySec += studySec
    totalGameSec += gameSec

    if (ev.status === 'SUCCESS') successCount++
    else if (ev.status === 'FAILED') failedCount++
    else activeCount++
  }

  const totalEventSec = totalStudySec + totalGameSec
  const netDeltaSec = totalStudySec - totalGameSec
  const studySharePct = totalEventSec > 0 ? Math.round((totalStudySec / totalEventSec) * 100) : 50
  const closedCount = successCount + failedCount
  const compliancePct = closedCount > 0 ? Math.round((successCount / closedCount) * 100) : null

  // Compute Track A (All-Device Background Probe + iPhone Screen Time)
  let pcActiveSec = 0
  let iosActiveSec = 0
  for (const u of report.usages) {
    if (u.os_type === 'ios' || u.source === 'IOS_SHORTCUT') {
      iosActiveSec += u.active_sec
    } else {
      pcActiveSec += u.active_sec
    }
  }
  const allDeviceSec = pcActiveSec + iosActiveSec
  const hasIPhoneRecord = report.usages.some((u) => u.os_type === 'ios' || u.source === 'IOS_SHORTCUT')

  // PC Focus Capture Ratio: compares foreground tracked event time (which happens on PCs) against PC silent probe active time
  const pcCapturePct =
    pcActiveSec > 0 ? Math.min(100, Math.round((totalEventSec / pcActiveSec) * 100)) : null
  const pcUntrackedSec = Math.max(0, pcActiveSec - totalEventSec)

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Track B (7 cols): 1:1 Study-Game Discipline Hedging Ledger */}
      <div className="lg:col-span-7 ot-card rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-text">
              <Scale className="w-3.5 h-3.5" />
              <span>轨道一 · 1:1 自律事件对冲账本</span>
            </div>
            <p className="text-[11px] text-ink-secondary mt-0.5">
              前台手动契约计时 · 单事件内「学习 ≥ 游戏」即盖章成功，时长不跨天结转
            </p>
          </div>

          <span
            className={`px-2.5 py-1 rounded-xl text-xs font-bold font-mono border ${
              totalEventSec === 0
                ? 'bg-subtle text-ink-secondary border-line'
                : netDeltaSec >= 0
                  ? 'bg-success-soft text-success-text border-success-border'
                  : 'bg-danger-soft text-danger-text border-danger-border'
            }`}
          >
            {totalEventSec === 0 ? '今日待开局' : `净对冲 ${formatSignedDelta(netDeltaSec)}`}
          </span>
        </div>

        {/* Main Study vs Game Numbers */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="rounded-xl bg-brand-soft/55 border border-brand-border/60 p-3.5">
            <div className="flex items-center justify-between text-xs text-brand-text font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5" />
                学习有效投入
              </span>
              {totalEventSec > 0 && <span className="font-mono">{studySharePct}%</span>}
            </div>
            <div className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight font-mono tabular-nums text-ink">
              {formatDurationSmart(totalStudySec)}
            </div>
            <div className="text-[11px] text-ink-secondary mt-0.5">
              {formatHMChinese(totalStudySec)}
            </div>
          </div>

          <div className="rounded-xl bg-game-soft/75 border border-game-border/70 p-3.5">
            <div className="flex items-center justify-between text-xs text-game-text font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Gamepad2 className="w-3.5 h-3.5" />
                游戏娱乐消耗
              </span>
              {totalEventSec > 0 && <span className="font-mono">{100 - studySharePct}%</span>}
            </div>
            <div className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight font-mono tabular-nums text-ink">
              {formatDurationSmart(totalGameSec)}
            </div>
            <div className="text-[11px] text-ink-secondary mt-0.5">
              {formatHMChinese(totalGameSec)}
            </div>
          </div>
        </div>

        {/* 1:1 Tug-of-War Balance Bar + Event Tally */}
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-ink-secondary">
              <span>对冲天平（中线 = 1:1 平衡线）</span>
              <span className="font-mono">
                {totalGameSec > 0
                  ? `学游比 ${(totalStudySec / totalGameSec).toFixed(2)} : 1`
                  : totalStudySec > 0
                    ? '纯学习顺差 ∞'
                    : '暂无计时切片'}
              </span>
            </div>
            <div className="relative h-3 rounded-full bg-subtle border border-line overflow-hidden">
              {totalEventSec > 0 ? (
                <>
                  <div
                    className="absolute inset-y-0 left-0 bg-brand transition-all duration-500"
                    style={{ width: `${studySharePct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 right-0 bg-game transition-all duration-500"
                    style={{ width: `${100 - studySharePct}%` }}
                  />
                </>
              ) : null}
              <div
                className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-0.5 bg-ink z-10"
                title="1:1 对冲基准线"
              />
            </div>
          </div>

          <div className="pt-2.5 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-success-soft text-success-text border border-success-border font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                成功 {successCount}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-danger-soft text-danger-text border border-danger-border font-semibold">
                <XCircle className="w-3.5 h-3.5" />
                失败 {failedCount}
              </span>
              {activeCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-soft text-brand-text border border-brand-border font-medium">
                  进行中 {activeCount}
                </span>
              )}
            </div>

            <div className="text-xs text-ink-secondary font-medium">
              {compliancePct !== null ? (
                <span>
                  事件达标率{' '}
                  <strong
                    className={`font-mono ${
                      failedCount === 0 ? 'text-success-text' : 'text-ink'
                    }`}
                  >
                    {compliancePct}%
                  </strong>
                </span>
              ) : (
                <span className="text-ink-muted">尚无已归档事件</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Track A (5 cols): All-Device Real Screen Time Ledger */}
      <div className="lg:col-span-5 ot-card rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-2xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Monitor className="w-3.5 h-3.5 text-device-win" />
              <span>轨道二 · 全设备真实活跃总时长</span>
            </div>
            <p className="text-[11px] text-ink-secondary mt-0.5">
              电脑后台四维探针 + iPhone 屏幕时间 · 客观镜像，不参与事件成败
            </p>
          </div>
        </div>

        {/* Big All-Device Total + PC vs iPhone Split */}
        <div className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-[11px] text-ink-secondary">全设备合计活跃</div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight font-mono tabular-nums text-ink mt-0.5">
                {formatDurationSmart(allDeviceSec)}
              </div>
            </div>
            <div className="text-right text-[11px] text-ink-secondary">
              <div>{report.usages.length} 台设备已上报</div>
              <div className="font-mono text-ink-muted">{formatHMChinese(allDeviceSec)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-subtle border border-line p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary">
                <Laptop className="w-3.5 h-3.5 text-device-win" />
                电脑端静默累计
              </div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-ink">
                {formatDurationSmart(pcActiveSec)}
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenIPhoneSync}
              className="rounded-xl bg-subtle hover:bg-hover border border-line p-3 text-left transition-colors group"
              title="点击录入或更新 iPhone 屏幕使用时间"
            >
              <div className="flex items-center justify-between text-[11px] font-medium text-ink-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-device-ios" />
                  iPhone 屏幕时间
                </span>
                <span className="text-[10px] text-brand-text opacity-80 group-hover:opacity-100">
                  {hasIPhoneRecord ? '更新' : '+ 补录'}
                </span>
              </div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-ink">
                {hasIPhoneRecord ? formatDurationSmart(iosActiveSec) : '未同步'}
              </div>
            </button>
          </div>
        </div>

        {/* Stacked Device Proportion Bar & PC Focus Capture Insight */}
        <div className="space-y-3">
          <div className="h-2.5 rounded-full bg-subtle border border-line overflow-hidden flex">
            {allDeviceSec > 0 ? (
              report.usages.map((u) => {
                const pct = Math.max(2, (u.active_sec / allDeviceSec) * 100)
                const barColor =
                  u.os_type === 'ios'
                    ? 'bg-device-ios'
                    : u.os_type === 'macos'
                      ? 'bg-device-mac'
                      : 'bg-device-win'
                return (
                  <div
                    key={u.id}
                    className={`${barColor} h-full border-r border-surface last:border-r-0 transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                    title={`${u.device_name || u.device_id}: ${formatHMChinese(u.active_sec)}`}
                  />
                )
              })
            ) : null}
          </div>

          <div className="pt-2.5 border-t border-line flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-ink-secondary">
              <ShieldCheck className="w-3.5 h-3.5 text-brand-text shrink-0" />
              {pcCapturePct !== null ? (
                <span>
                  电脑时间纳管率 <strong className="text-ink font-mono">{pcCapturePct}%</strong>
                </span>
              ) : (
                <span>等待桌面探针同步活跃时长</span>
              )}
            </span>

            {pcActiveSec > 0 && (
              <span className="text-[11px] font-mono text-ink-muted" title="电脑后台活跃时长减去前台事件计时时长">
                闲散未计 {formatDurationSmart(pcUntrackedSec)}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
