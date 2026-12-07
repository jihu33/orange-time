import { useMemo, useState } from 'react'
import {
  Award,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Flame,
  Gamepad2,
  Monitor,
  Scale,
  Timer,
} from 'lucide-react'
import type { CalendarDaySummary } from '../types'
import {
  computePeriodMetrics,
  formatDurationSmart,
  formatISODateLocal,
  formatSignedDelta,
  parseISODateLocal,
  shiftLogicalDate,
} from '../utils/ledger'
import { SegmentedTabs } from './SegmentedTabs'

interface PeriodAnalyticsViewProps {
  calendarDays: CalendarDaySummary[]
  selectedDate: string
  todayDate: string
  onJumpToDay: (dayDate: string) => void
}

type WindowRange = '14' | '30' | '90'

const WEEK_HEADERS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

export function PeriodAnalyticsView({
  calendarDays,
  selectedDate,
  todayDate,
  onJumpToDay,
}: PeriodAnalyticsViewProps) {
  const [range, setRange] = useState<WindowRange>('14')
  const [hoveredDate, setHoveredDate] = useState<string | null>(null)
  const [monthCursor, setMonthCursor] = useState(() => {
    const base = selectedDate ? parseISODateLocal(selectedDate) : new Date()
    return new Date(base.getFullYear(), base.getMonth(), 1)
  })

  const windowDaysCount = Number(range)

  const dayMap = useMemo(() => {
    const map = new Map<string, CalendarDaySummary>()
    for (const d of calendarDays) {
      map.set(d.day_date, d)
    }
    return map
  }, [calendarDays])

  // Build a continuous chronological series ending at todayDate so empty days also appear truthfully
  const series = useMemo(() => {
    const anchor = todayDate || formatISODateLocal(new Date())
    const rows: CalendarDaySummary[] = []
    for (let i = windowDaysCount - 1; i >= 0; i--) {
      const dateStr = shiftLogicalDate(anchor, -i)
      const found = dayMap.get(dateStr)
      rows.push(
        found ?? {
          day_date: dateStr,
          success_event_count: 0,
          failed_event_count: 0,
          total_study_sec: 0,
          total_game_sec: 0,
          total_device_sec: 0,
        },
      )
    }
    return rows
  }, [dayMap, todayDate, windowDaysCount])

  const metrics = useMemo(
    () => computePeriodMetrics(calendarDays, windowDaysCount),
    [calendarDays, windowDaysCount],
  )

  const maxStudyOrGameSec = useMemo(
    () => Math.max(1800, ...series.map((d) => Math.max(d.total_study_sec, d.total_game_sec))),
    [series],
  )

  const maxDeviceSec = useMemo(
    () =>
      Math.max(
        3600,
        ...series.map((d) => Math.max(d.total_device_sec, d.total_study_sec + d.total_game_sec)),
      ),
    [series],
  )

  const inspectedDay = useMemo(() => {
    if (hoveredDate) {
      const found = series.find((s) => s.day_date === hoveredDate)
      if (found) return found
    }
    return series[series.length - 1] ?? null
  }, [hoveredDate, series])

  const monthCells = useMemo(() => {
    const year = monthCursor.getFullYear()
    const month = monthCursor.getMonth()
    const first = new Date(year, month, 1)
    const daysCount = new Date(year, month + 1, 0).getDate()
    const offset = (first.getDay() + 6) % 7

    const cells: { dateStr: string | null; dayNum: number }[] = []
    for (let i = 0; i < offset; i++) cells.push({ dateStr: null, dayNum: 0 })
    for (let d = 1; d <= daysCount; d++) {
      cells.push({
        dateStr: formatISODateLocal(new Date(year, month, d)),
        dayNum: d,
      })
    }
    return {
      title: `${year}年${month + 1}月`,
      cells,
    }
  }, [monthCursor])

  const avgDeviceSec =
    metrics.activeDaysCount > 0
      ? Math.round(metrics.totalDeviceSec / metrics.activeDaysCount)
      : 0

  return (
    <div className="space-y-5 ot-view-enter">
      {/* Range Selector Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-ink">周期自律复盘与月度账本</h1>
          <p className="text-xs text-ink-secondary">
            点击任意柱状条或日历格子，可直接下钻至对应作息日的完整接力明细
          </p>
        </div>

        <SegmentedTabs<WindowRange>
          value={range}
          onChange={setRange}
          options={[
            { value: '14', label: '近 14 天' },
            { value: '30', label: '近 30 天' },
            { value: '90', label: '近 90 天' },
          ]}
        />
      </div>

      {/* 4 Discipline Summary KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="ot-card rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-brand-text font-semibold">
            <span>连续零败绩连胜</span>
            <Flame className="w-4 h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-ink">
            {metrics.zeroFailStreak} <span className="text-sm font-normal text-ink-secondary">天</span>
          </div>
          <div className="text-[11px] text-ink-secondary">
            近 {range} 天内共 {metrics.activeDaysCount} 个活跃记录日
          </div>
        </div>

        <div className="ot-card rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-success-text font-semibold">
            <span>事件综合达标率</span>
            <Award className="w-4 h-4" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-ink">
            {metrics.complianceRatePct !== null ? `${metrics.complianceRatePct}%` : '—'}
          </div>
          <div className="text-[11px] text-ink-secondary">
            成功 {metrics.totalSuccessEvents} 场 · 失败 {metrics.totalFailedEvents} 场
          </div>
        </div>

        <div className="ot-card rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-ink font-semibold">
            <span>累计对冲净顺差</span>
            <Scale className="w-4 h-4 text-brand-text" />
          </div>
          <div
            className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
              metrics.netStudyDeltaSec >= 0 ? 'text-success-text' : 'text-danger-text'
            }`}
          >
            {formatSignedDelta(metrics.netStudyDeltaSec)}
          </div>
          <div className="text-[11px] text-ink-secondary">
            学习 {formatDurationSmart(metrics.totalStudySec)} / 游戏{' '}
            {formatDurationSmart(metrics.totalGameSec)}
            {metrics.studyGameRatio !== null && ` (${metrics.studyGameRatio}:1)`}
          </div>
        </div>

        <div className="ot-card rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-ink font-semibold">
            <span>全设备日均活跃</span>
            <Monitor className="w-4 h-4 text-device-win" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-ink">
            {formatDurationSmart(avgDeviceSec)}
          </div>
          <div className="text-[11px] text-ink-secondary">
            周期全设备累计 {formatDurationSmart(metrics.totalDeviceSec)}
          </div>
        </div>
      </section>

      {/* Chart 1: Study vs Game Dual-Bar Hedging Trend */}
      <section className="ot-card rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-ink">每日学习 vs 游戏对冲趋势</h2>
            <p className="text-[11px] text-ink-secondary">
              橙柱为学习投入，靛蓝柱为游戏消耗；底部圆点代表当日事件是否全胜达标
            </p>
          </div>

          {inspectedDay && (
            <div className="rounded-xl bg-subtle border border-line px-3 py-1.5 flex flex-wrap items-center gap-3 text-xs font-mono">
              <span className="font-bold text-ink">{inspectedDay.day_date}</span>
              <span className="text-brand-text inline-flex items-center gap-1">
                <Timer className="w-3 h-3" /> {formatDurationSmart(inspectedDay.total_study_sec)}
              </span>
              <span className="text-game-text inline-flex items-center gap-1">
                <Gamepad2 className="w-3 h-3" /> {formatDurationSmart(inspectedDay.total_game_sec)}
              </span>
              <span className="text-ink-secondary">
                ✅{inspectedDay.success_event_count} / ❌{inspectedDay.failed_event_count}
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto pb-1">
          <div
            className="grid items-end gap-1 sm:gap-1.5 min-w-[540px] h-48 pt-4 px-1"
            style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}
          >
            {series.map((d) => {
              const studyH =
                d.total_study_sec > 0
                  ? Math.max(6, Math.round((d.total_study_sec / maxStudyOrGameSec) * 136))
                  : 2
              const gameH =
                d.total_game_sec > 0
                  ? Math.max(6, Math.round((d.total_game_sec / maxStudyOrGameSec) * 136))
                  : 2
              const isInspected = inspectedDay?.day_date === d.day_date
              const hasFail = d.failed_event_count > 0
              const hasSucc = d.success_event_count > 0

              return (
                <button
                  key={d.day_date}
                  type="button"
                  onMouseEnter={() => setHoveredDate(d.day_date)}
                  onClick={() => onJumpToDay(d.day_date)}
                  className={`group flex flex-col items-center justify-end h-full rounded-lg px-0.5 py-1 transition-colors cursor-pointer ${
                    isInspected ? 'bg-subtle' : 'hover:bg-subtle/60'
                  }`}
                  title={`点击查看 ${d.day_date} 账本`}
                >
                  <div className="flex items-end justify-center gap-0.5 w-full flex-1">
                    <div
                      className={`w-1/2 max-w-[12px] rounded-t-sm transition-all ${
                        d.total_study_sec > 0 ? 'bg-brand' : 'bg-line/50'
                      }`}
                      style={{ height: `${studyH}px` }}
                    />
                    <div
                      className={`w-1/2 max-w-[12px] rounded-t-sm transition-all ${
                        d.total_game_sec > 0 ? 'bg-game' : 'bg-line/50'
                      }`}
                      style={{ height: `${gameH}px` }}
                    />
                  </div>

                  {/* Verdict Indicator Dot */}
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1.5 ${
                      hasFail
                        ? 'bg-danger-text'
                        : hasSucc
                          ? 'bg-success-text'
                          : 'bg-line-strong/50'
                    }`}
                  />

                  {/* Sparse Date Label */}
                  {series.length <= 31 && (
                    <span className="text-[9px] font-mono text-ink-muted mt-0.5">
                      {d.day_date.slice(8)}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* Chart 2: All-Device Physical Screen Time vs Tracked Event Time */}
      <section className="ot-card rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-ink">全设备屏幕活跃总时长走势（含电脑 + iPhone）</h2>
            <p className="text-[11px] text-ink-secondary">
              浅蓝底柱为当日全设备物理屏幕总时长，内部暖橙条为纳入自律事件计时的有效比重
            </p>
          </div>
          {inspectedDay && (
            <span className="text-xs font-mono text-ink-secondary">
              {inspectedDay.day_date} 全设备活跃：
              <strong className="text-ink ml-1">
                {formatDurationSmart(inspectedDay.total_device_sec)}
              </strong>
            </span>
          )}
        </div>

        <div className="overflow-x-auto pb-1">
          <div
            className="grid items-end gap-1 sm:gap-1.5 min-w-[540px] h-32 pt-2 px-1"
            style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}
          >
            {series.map((d) => {
              const totalDevH =
                d.total_device_sec > 0
                  ? Math.max(6, Math.round((d.total_device_sec / maxDeviceSec) * 96))
                  : 2
              const trackedSec = d.total_study_sec + d.total_game_sec
              const trackedH =
                trackedSec > 0
                  ? Math.min(totalDevH, Math.max(4, Math.round((trackedSec / maxDeviceSec) * 96)))
                  : 0

              return (
                <button
                  key={d.day_date}
                  type="button"
                  onMouseEnter={() => setHoveredDate(d.day_date)}
                  onClick={() => onJumpToDay(d.day_date)}
                  className="flex flex-col items-center justify-end h-full rounded-lg py-1 hover:bg-subtle/60 cursor-pointer"
                >
                  <div
                    className={`relative w-full max-w-[18px] rounded-t-md overflow-hidden ${
                      d.total_device_sec > 0
                        ? 'bg-device-win/35 border border-device-win/50'
                        : 'bg-line/40'
                    }`}
                    style={{ height: `${totalDevH}px` }}
                  >
                    {trackedH > 0 && (
                      <div
                        className="absolute bottom-0 inset-x-0 bg-brand/85"
                        style={{ height: `${trackedH}px` }}
                      />
                    )}
                  </div>
                  {series.length <= 31 && (
                    <span className="text-[9px] font-mono text-ink-muted mt-1">
                      {d.day_date.slice(8)}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* Full-Size Monthly Ledger Matrix */}
      <section className="ot-card rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-brand-text" />
            <h2 className="text-sm font-bold text-ink">月度全量账本日历</h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setMonthCursor((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
              }
              className="ot-btn-secondary p-1.5 rounded-lg"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold font-mono px-2 text-ink">{monthCells.title}</span>
            <button
              type="button"
              onClick={() =>
                setMonthCursor((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
              }
              className="ot-btn-secondary p-1.5 rounded-lg"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-ink-muted">
          {WEEK_HEADERS.map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {monthCells.cells.map((cell, idx) => {
            if (!cell.dateStr) {
              return <div key={`empty-${idx}`} className="min-h-[68px] sm:min-h-[84px]" />
            }
            const d = dayMap.get(cell.dateStr)
            const isFuture = Boolean(todayDate && cell.dateStr > todayDate)
            const isSelected = cell.dateStr === selectedDate
            const isToday = cell.dateStr === todayDate
            const succ = d?.success_event_count ?? 0
            const fail = d?.failed_event_count ?? 0

            const tone =
              fail > 0
                ? 'bg-danger-soft/65 border-danger-border'
                : succ > 0
                  ? 'bg-success-soft/65 border-success-border'
                  : 'bg-subtle/45 border-line'

            return (
              <button
                key={cell.dateStr}
                type="button"
                disabled={isFuture}
                onClick={() => cell.dateStr && onJumpToDay(cell.dateStr)}
                className={`min-h-[68px] sm:min-h-[84px] rounded-xl border p-2 text-left flex flex-col justify-between transition-all ${
                  isFuture
                    ? 'opacity-30 cursor-not-allowed bg-subtle/20 border-line/50'
                    : `${tone} hover:shadow-xs cursor-pointer`
                } ${isSelected ? 'ring-2 ring-brand' : ''}`}
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    className={`text-xs font-mono font-bold ${
                      isToday ? 'text-brand-text' : 'text-ink'
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  {succ + fail > 0 && (
                    <span className="text-[10px] font-mono text-ink-secondary hidden sm:inline">
                      {fail === 0 ? `✅${succ}` : `✅${succ} ❌${fail}`}
                    </span>
                  )}
                </div>

                {d && (d.total_study_sec > 0 || d.total_game_sec > 0 || d.total_device_sec > 0) ? (
                  <div className="space-y-0.5 text-[10px] font-mono leading-tight">
                    {d.total_study_sec > 0 && (
                      <div className="text-brand-text truncate">
                        学 {formatDurationSmart(d.total_study_sec)}
                      </div>
                    )}
                    {d.total_game_sec > 0 && (
                      <div className="text-game-text truncate">
                        游 {formatDurationSmart(d.total_game_sec)}
                      </div>
                    )}
                    {d.total_study_sec === 0 && d.total_game_sec === 0 && d.total_device_sec > 0 && (
                      <div className="text-ink-muted truncate">
                        屏 {formatDurationSmart(d.total_device_sec)}
                      </div>
                    )}
                  </div>
                ) : (
                  <div />
                )}
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
