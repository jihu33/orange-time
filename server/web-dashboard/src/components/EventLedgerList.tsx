import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Gamepad2,
  Laptop,
  PauseCircle,
  Scissors,
  Sparkles,
  Timer,
  XCircle,
} from 'lucide-react'
import { formatClock, formatHMS } from '../../../../shared/ui/format'
import type { LiveEventClock } from '../hooks/useLiveEventClock'
import type {
  EventFilterKey,
  EventSegment,
  EventWithSegments,
  TimeEvent,
} from '../types'
import {
  archetypeMeta,
  classifyEventArchetype,
  closeTriggerLabel,
  formatDurationSmart,
  formatSignedDelta,
  formatTimeHM,
  stopReasonLabel,
} from '../utils/ledger'

interface EventLedgerListProps {
  events: EventWithSegments[]
  isViewingToday: boolean
  activeEvent: TimeEvent | null
  activeSegment: EventSegment | null
  liveClock: LiveEventClock
}

export function EventLedgerList({
  events,
  isViewingToday,
  activeEvent,
  activeSegment,
  liveClock,
}: EventLedgerListProps) {
  const [filter, setFilter] = useState<EventFilterKey>('all')
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({})

  const counts = useMemo(() => {
    let composite = 0
    let study = 0
    let game = 0
    let success = 0
    let failed = 0
    for (const { event } of events) {
      const arch = classifyEventArchetype(event)
      if (arch === 'composite') composite++
      else if (arch === 'study_only' || arch === 'offline_study') study++
      else if (arch === 'game_only') game++
      if (event.status === 'SUCCESS') success++
      if (event.status === 'FAILED') failed++
    }
    return { all: events.length, composite, study, game, success, failed }
  }, [events])

  const filteredEvents = useMemo(() => {
    return events.filter(({ event }) => {
      if (filter === 'all') return true
      if (filter === 'success') return event.status === 'SUCCESS'
      if (filter === 'failed') return event.status === 'FAILED'
      const arch = classifyEventArchetype(event)
      if (filter === 'composite') return arch === 'composite'
      if (filter === 'study') return arch === 'study_only' || arch === 'offline_study'
      if (filter === 'game') return arch === 'game_only'
      return true
    })
  }, [events, filter])

  const filterOptions: { key: EventFilterKey; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: counts.all },
    { key: 'composite', label: '复合对冲', count: counts.composite },
    { key: 'study', label: '单独学习', count: counts.study },
    { key: 'success', label: '成功', count: counts.success },
    { key: 'failed', label: '失败', count: counts.failed },
  ]

  function isSegmentsOpen(ev: TimeEvent, segCount: number): boolean {
    if (expandedMap[ev.id] !== undefined) return expandedMap[ev.id]
    if (ev.status === 'RUNNING' || ev.status === 'PAUSED_RELAY') return true
    return segCount > 1 && segCount <= 4
  }

  function toggleSegments(eventId: string, currentOpen: boolean) {
    setExpandedMap((prev) => ({ ...prev, [eventId]: !currentOpen }))
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-ink">自律事件契约与接力账单</h2>
          <p className="text-[11px] text-ink-secondary">
            共 {events.length} 笔事件记录 · 点击卡片可展开查看跨电脑接力切片明细
          </p>
        </div>

        {events.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {filterOptions.map((opt) => {
              if (opt.key !== 'all' && opt.count === 0) return null
              const active = filter === opt.key
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setFilter(opt.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                    active ? 'ot-btn-outline' : 'ot-btn-secondary'
                  }`}
                >
                  {opt.label} <span className="font-mono opacity-75">{opt.count}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {events.length === 0 ? (
        <div className="ot-card rounded-2xl p-10 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-2xl bg-brand-soft border border-brand-border text-brand-text mx-auto flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="text-sm font-semibold text-ink">本作息日尚无手动自律事件</div>
          <p className="text-xs text-ink-secondary max-w-md mx-auto leading-relaxed">
            电脑开机默认保持待机静默统计设备活跃时长；当你在桌面悬浮挂件输入学习或游戏名称并点击「开始」时，契约账单将实时呈现在此处。
          </p>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="ot-card rounded-2xl p-8 text-center text-xs text-ink-secondary">
          当前筛选条件下没有匹配的事件记录
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEvents.map(({ event: ev, segments }) => {
            const segs = segments ?? []
            const isLiveEv = Boolean(isViewingToday && activeEvent && activeEvent.id === ev.id)
            const studySec = isLiveEv ? liveClock.studySec : ev.total_study_sec
            const gameSec = isLiveEv ? liveClock.gameSec : ev.total_game_sec
            const deltaSec = studySec - gameSec
            const maxSideSec = Math.max(1, studySec, gameSec)
            const arch = classifyEventArchetype(ev, gameSec, studySec)
            const archInfo = archetypeMeta(arch)
            const triggerText = closeTriggerLabel(ev.close_trigger)
            const isHardCutoff = ev.close_trigger === 'HARD_CUTOFF'
            const openSegs = isSegmentsOpen(ev, segs.length)

            // Detect whether this event involved multiple distinct PCs (cross-device relay!)
            const uniqueDeviceCount = new Set(segs.map((s) => s.device_id).filter(Boolean)).size
            const isCrossDeviceRelay = uniqueDeviceCount >= 2

            const leftStripe =
              ev.status === 'SUCCESS'
                ? 'border-l-emerald-500'
                : ev.status === 'FAILED'
                  ? 'border-l-rose-500'
                  : ev.status === 'RUNNING'
                    ? 'border-l-brand'
                    : 'border-l-amber-500'

            return (
              <article
                key={ev.id}
                className={`ot-card rounded-2xl border-l-4 ${leftStripe} p-4 space-y-3 transition-shadow hover:shadow-sm`}
              >
                {/* Top Row: Status Stamp, Titles & Archetype Tags */}
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* Verdict / Status Stamp */}
                      {ev.status === 'SUCCESS' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-success-soft text-success-text border border-success-border">
                          <CheckCircle2 className="w-3 h-3" />
                          成功达标
                        </span>
                      )}
                      {ev.status === 'FAILED' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-danger-soft text-danger-text border border-danger-border">
                          <XCircle className="w-3 h-3" />
                          对冲未达标
                        </span>
                      )}
                      {ev.status === 'RUNNING' && (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold bg-brand-soft text-brand-text border border-brand-border">
                          <span className="w-1.5 h-1.5 rounded-full bg-current ot-live-dot" />
                          实时计时中
                        </span>
                      )}
                      {ev.status === 'PAUSED_RELAY' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-warning-soft text-warning-text border border-warning-border">
                          <PauseCircle className="w-3 h-3" />
                          挂起待接力
                        </span>
                      )}

                      {/* Archetype Badge */}
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${archInfo.badgeClass}`}
                      >
                        {ev.created_offline && <CloudOff className="w-3 h-3" />}
                        {archInfo.label}
                      </span>

                      {isCrossDeviceRelay && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-subtle text-ink-secondary border border-line">
                          <Laptop className="w-3 h-3 text-brand-text" />
                          跨电脑接力 ({uniqueDeviceCount}台)
                        </span>
                      )}

                      {triggerText && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                            isHardCutoff
                              ? 'bg-warning-soft text-warning-text border-warning-border'
                              : 'bg-subtle text-ink-muted border-line'
                          }`}
                        >
                          {isHardCutoff && <Scissors className="w-2.5 h-2.5" />}
                          {triggerText}
                        </span>
                      )}
                    </div>

                    {/* Event Titles */}
                    <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink pt-0.5">
                      {ev.study_title && (
                        <span className="inline-flex items-center gap-1.5">
                          <Timer className="w-3.5 h-3.5 text-brand shrink-0" />
                          <span>{ev.study_title}</span>
                        </span>
                      )}
                      {ev.study_title && ev.game_title && (
                        <span className="text-ink-muted text-xs font-normal">⇄</span>
                      )}
                      {ev.game_title && (
                        <span className="inline-flex items-center gap-1.5">
                          <Gamepad2 className="w-3.5 h-3.5 text-game shrink-0" />
                          <span>{ev.game_title}</span>
                        </span>
                      )}
                      {!ev.study_title && !ev.game_title && <span>未命名事件</span>}
                    </div>
                  </div>

                  {/* Right Time Window & Net Delta */}
                  <div className="text-right shrink-0 space-y-1">
                    <div className="text-[11px] font-mono text-ink-muted">
                      {formatTimeHM(ev.created_at)} → {ev.closed_at ? formatTimeHM(ev.closed_at) : '进行中'}
                    </div>
                    <div
                      className={`text-xs font-mono font-bold ${
                        deltaSec >= 0 ? 'text-success-text' : 'text-danger-text'
                      }`}
                    >
                      {deltaSec >= 0
                        ? `顺差 ${formatSignedDelta(deltaSec)}`
                        : `欠债 ${formatSignedDelta(deltaSec)}`}
                    </div>
                  </div>
                </div>

                {/* Dual Comparison Bars: Study vs Game */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-subtle/65 rounded-xl p-3 border border-line/80">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-brand-text font-semibold inline-flex items-center gap-1">
                        <Timer className="w-3 h-3" /> 学习时长
                      </span>
                      <span className="font-mono font-bold text-ink">
                        {isLiveEv ? formatHMS(studySec) : formatDurationSmart(studySec)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surface border border-line overflow-hidden">
                      <div
                        className="h-full bg-brand rounded-full transition-all duration-300"
                        style={{ width: `${studySec > 0 ? Math.max(4, (studySec / maxSideSec) * 100) : 0}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-game-text font-semibold inline-flex items-center gap-1">
                        <Gamepad2 className="w-3 h-3" /> 游戏时长
                      </span>
                      <span className="font-mono font-bold text-ink">
                        {isLiveEv ? formatHMS(gameSec) : formatDurationSmart(gameSec)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surface border border-line overflow-hidden">
                      <div
                        className="h-full bg-game rounded-full transition-all duration-300"
                        style={{ width: `${gameSec > 0 ? Math.max(4, (gameSec / maxSideSec) * 100) : 0}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Relay Segments Chain Footer / Accordion */}
                {segs.length > 0 && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => toggleSegments(ev.id, openSegs)}
                      className="w-full flex items-center justify-between text-[11px] text-ink-secondary hover:text-ink transition-colors pt-0.5"
                    >
                      <span>
                        计时接力切片链（共 <strong className="font-mono text-ink">{segs.length}</strong> 段）
                      </span>
                      <span className="inline-flex items-center gap-1 text-brand-text font-medium">
                        {openSegs ? (
                          <>
                            收起切片 <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            展开切片 <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </span>
                    </button>

                    {openSegs && (
                      <div className="space-y-1.5 pt-1">
                        {segs.map((seg, idx) => {
                          const isSegLive = Boolean(
                            isViewingToday && activeSegment && activeSegment.id === seg.id && !seg.end_at,
                          )
                          const segDur = isSegLive ? liveClock.segmentElapsedSec : seg.duration_sec
                          const prevDevice = idx > 0 ? segs[idx - 1]?.device_id : null
                          const handedOffDevice = Boolean(prevDevice && prevDevice !== seg.device_id)
                          const reasonText = stopReasonLabel(seg.stop_reason)

                          return (
                            <div
                              key={seg.id}
                              className={`rounded-xl px-3 py-2 border text-xs flex flex-wrap items-center justify-between gap-2 ${
                                isSegLive
                                  ? 'bg-brand-soft/40 border-brand-border'
                                  : 'bg-surface border-line'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[11px] text-ink-muted">
                                  #{idx + 1}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                    seg.phase === 'STUDY'
                                      ? 'bg-brand-soft text-brand-text'
                                      : 'bg-game-soft text-game-text'
                                  }`}
                                >
                                  {seg.phase === 'STUDY' ? (
                                    <>
                                      <Timer className="w-3 h-3" /> 学习
                                    </>
                                  ) : (
                                    <>
                                      <Gamepad2 className="w-3 h-3" /> 游戏
                                    </>
                                  )}
                                </span>

                                <span className="inline-flex items-center gap-1 text-ink font-medium">
                                  {handedOffDevice && (
                                    <ArrowRight
                                      className="w-3 h-3 text-brand-text"
                                      aria-label="跨机接力"
                                    />
                                  )}
                                  <Laptop className="w-3 h-3 text-ink-muted" />
                                  {seg.device_name || seg.device_id || '桌面端'}
                                </span>

                                {handedOffDevice && (
                                  <span className="px-1.5 py-0.5 rounded bg-brand-soft text-brand-text text-[10px] font-medium">
                                    跨机接力
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2.5 font-mono text-[11px] text-ink-secondary">
                                <span>
                                  {formatClock(seg.start_at)} →{' '}
                                  {isSegLive ? '计时中' : formatClock(seg.end_at)}
                                </span>
                                <span className="font-bold text-ink">
                                  {isSegLive ? formatHMS(segDur) : formatDurationSmart(segDur)}
                                </span>
                                {reasonText && (
                                  <span className="px-1.5 py-0.5 rounded bg-subtle border border-line text-[10px] font-sans text-ink-secondary">
                                    {reasonText}
                                  </span>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
