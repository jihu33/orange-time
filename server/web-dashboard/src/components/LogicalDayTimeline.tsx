import { useMemo, useState } from 'react'
import { Clock, Gamepad2, Timer } from 'lucide-react'
import type { LiveEventClock } from '../hooks/useLiveEventClock'
import type { AppSettings, EventSegment, EventWithSegments, LogicalDay } from '../types'
import {
  formatCutoffClock,
  formatDurationSmart,
  formatTimeHM,
  stopReasonLabel,
} from '../utils/ledger'

interface LogicalDayTimelineProps {
  day: LogicalDay
  events: EventWithSegments[]
  settings: AppSettings
  isViewingToday: boolean
  activeSegment: EventSegment | null
  liveClock: LiveEventClock
}

interface PlottedBlock {
  id: string
  phase: 'STUDY' | 'GAME'
  title: string
  deviceName: string
  startIso: string
  endIso?: string
  durationSec: number
  stopReason?: string
  leftPct: number
  widthPct: number
  isLive: boolean
}

export function LogicalDayTimeline({
  day,
  events,
  settings,
  isViewingToday,
  activeSegment,
  liveClock,
}: LogicalDayTimelineProps) {
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null)
  const cutoffStr = formatCutoffClock(settings)

  const { dayStartMs, daySpanMs, blocks, nowPct, hourLabels } = useMemo(() => {
    const startMs = new Date(day.start_at).getTime()
    const endMs = new Date(day.end_at).getTime()
    const validBounds = !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs
    const fallbackStart = new Date(`${day.day_date}T04:00:00`).getTime()
    const baseStart = validBounds ? startMs : fallbackStart
    const span = validBounds ? endMs - startMs : 24 * 3600 * 1000

    const plotted: PlottedBlock[] = []

    for (const item of events) {
      const ev = item.event
      for (const seg of item.segments || []) {
        const segStart = new Date(seg.start_at).getTime()
        if (Number.isNaN(segStart)) continue
        const isLive = Boolean(
          isViewingToday && activeSegment && activeSegment.id === seg.id && !seg.end_at,
        )
        const segEnd = isLive
          ? liveClock.syncedNowMs
          : seg.end_at
            ? new Date(seg.end_at).getTime()
            : segStart + seg.duration_sec * 1000

        const clampedStart = Math.max(baseStart, Math.min(baseStart + span, segStart))
        const clampedEnd = Math.max(clampedStart, Math.min(baseStart + span, segEnd))
        const leftPct = ((clampedStart - baseStart) / span) * 100
        const rawWidthPct = ((clampedEnd - clampedStart) / span) * 100
        const widthPct = Math.max(0.45, Math.min(100 - leftPct, rawWidthPct))

        const durSec = isLive ? liveClock.segmentElapsedSec : seg.duration_sec
        const title =
          seg.phase === 'STUDY'
            ? ev.study_title || '学习'
            : ev.game_title || '游戏'

        plotted.push({
          id: seg.id,
          phase: seg.phase,
          title,
          deviceName: seg.device_name || seg.device_id || '桌面端',
          startIso: seg.start_at,
          endIso: seg.end_at,
          durationSec: durSec,
          stopReason: seg.stop_reason,
          leftPct,
          widthPct,
          isLive,
        })
      }
    }

    let currentNowPct: number | null = null
    if (isViewingToday && liveClock.syncedNowMs >= baseStart && liveClock.syncedNowMs <= baseStart + span) {
      currentNowPct = ((liveClock.syncedNowMs - baseStart) / span) * 100
    }

    const baseHour = settings.cutoff_hour ?? 4
    const labels: { pct: number; label: string }[] = [0, 4, 8, 12, 16, 20, 24].map((offsetH) => {
      const h = (baseHour + offsetH) % 24
      const hh = String(h).padStart(2, '0')
      const mm = String(settings.cutoff_minute ?? 0).padStart(2, '0')
      return {
        pct: (offsetH / 24) * 100,
        label: offsetH === 24 ? `次日 ${hh}:${mm}` : `${hh}:${mm}`,
      }
    })

    return {
      dayStartMs: baseStart,
      daySpanMs: span,
      blocks: plotted,
      nowPct: currentNowPct,
      hourLabels: labels,
    }
  }, [day, events, settings, isViewingToday, activeSegment, liveClock])

  const inspectedBlock = useMemo(() => {
    if (blocks.length === 0) return null
    if (selectedSegId) {
      const found = blocks.find((b) => b.id === selectedSegId)
      if (found) return found
    }
    return blocks[blocks.length - 1] ?? null
  }, [blocks, selectedSegId])

  void dayStartMs
  void daySpanMs

  return (
    <section className="ot-card rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-brand-text" />
          <h2 className="text-xs sm:text-sm font-bold text-ink">
            24h 作息日时间轴谱带
          </h2>
          <span className="text-[11px] font-mono text-ink-muted">
            ({cutoffStr} → 次日 {cutoffStr} 严格封账线)
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-ink-secondary">
            <span className="w-2.5 h-2.5 rounded-xs bg-brand inline-block" />
            学习切片
          </span>
          <span className="inline-flex items-center gap-1.5 text-ink-secondary">
            <span className="w-2.5 h-2.5 rounded-xs bg-game inline-block" />
            游戏切片
          </span>
          {nowPct !== null && (
            <span className="inline-flex items-center gap-1 text-brand-text font-medium">
              <span className="w-1.5 h-3 rounded-full bg-brand-text inline-block" />
              当前时刻
            </span>
          )}
        </div>
      </div>

      {/* 24h Track */}
      <div className="space-y-1.5">
        <div className="relative h-11 rounded-xl bg-subtle border border-line overflow-hidden select-none">
          {/* Subtle 4-hour grid dividers */}
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="absolute top-0 bottom-0 w-px bg-line/70 pointer-events-none"
              style={{ left: `${(i / 6) * 100}%` }}
            />
          ))}

          {/* Right edge strict cutoff warning stripe */}
          <div
            className="absolute top-0 bottom-0 right-0 w-1 bg-danger-border/70 pointer-events-none"
            title={`次日 ${cutoffStr} 严格一刀切结算线`}
          />

          {blocks.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center text-[11px] text-ink-muted">
              本作息日暂无前台计时切片
            </div>
          )}

          {blocks.map((b) => {
            const isSelected = inspectedBlock?.id === b.id
            return (
              <button
                key={b.id}
                type="button"
                onMouseEnter={() => setSelectedSegId(b.id)}
                onClick={() => setSelectedSegId(b.id)}
                style={{ left: `${b.leftPct}%`, width: `${b.widthPct}%` }}
                className={`absolute top-1.5 bottom-1.5 rounded-md transition-all cursor-pointer ${
                  b.phase === 'STUDY'
                    ? 'bg-brand hover:bg-brand-hover'
                    : 'bg-game hover:opacity-90'
                } ${isSelected ? 'ring-2 ring-ink/60 z-10' : 'opacity-90'} ${
                  b.isLive ? 'animate-pulse' : ''
                }`}
                title={`${b.phase === 'STUDY' ? '学习' : '游戏'} · ${b.title} (${formatDurationSmart(b.durationSec)})`}
              />
            )
          })}

          {/* Current time needle */}
          {nowPct !== null && (
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-ink z-20 pointer-events-none"
              style={{ left: `${nowPct}%` }}
            >
              <span className="absolute -top-0.5 -left-1 w-2.5 h-2.5 rounded-full bg-brand border-2 border-surface" />
            </div>
          )}
        </div>

        {/* Hour Axis Labels */}
        <div className="relative h-4 text-[10px] font-mono text-ink-muted">
          {hourLabels.map((tick, idx) => (
            <span
              key={idx}
              className={`absolute ${
                idx === 0
                  ? 'left-0'
                  : idx === hourLabels.length - 1
                    ? 'right-0 text-brand-text font-semibold'
                    : '-translate-x-1/2 hidden sm:inline'
              }`}
              style={
                idx > 0 && idx < hourLabels.length - 1
                  ? { left: `${tick.pct}%` }
                  : undefined
              }
            >
              {tick.label}
            </span>
          ))}
        </div>
      </div>

      {/* Inline Inspected Slice Detail Strip (works seamlessly on mobile tap & desktop hover) */}
      {inspectedBlock && (
        <div className="rounded-xl bg-subtle/80 border border-line px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                inspectedBlock.phase === 'STUDY'
                  ? 'bg-brand-soft text-brand-text'
                  : 'bg-game-soft text-game-text'
              }`}
            >
              {inspectedBlock.phase === 'STUDY' ? (
                <>
                  <Timer className="w-3 h-3" /> 学习
                </>
              ) : (
                <>
                  <Gamepad2 className="w-3 h-3" /> 游戏
                </>
              )}
            </span>
            <span className="font-semibold text-ink">{inspectedBlock.title}</span>
            <span className="text-ink-muted">·</span>
            <span className="text-ink-secondary">{inspectedBlock.deviceName}</span>
          </div>

          <div className="flex items-center gap-2.5 font-mono text-[11px] text-ink-secondary">
            <span>
              {formatTimeHM(inspectedBlock.startIso)} →{' '}
              {inspectedBlock.isLive ? '进行中' : formatTimeHM(inspectedBlock.endIso)}
            </span>
            <span className="font-bold text-ink">
              {formatDurationSmart(inspectedBlock.durationSec)}
            </span>
            {inspectedBlock.stopReason && (
              <span className="px-1.5 py-0.5 rounded bg-surface border border-line text-[10px] font-sans">
                {stopReasonLabel(inspectedBlock.stopReason)}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
