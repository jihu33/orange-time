import { useState } from 'react'
import { BookOpen, CheckCircle2, ChevronDown, Gamepad2, XCircle } from 'lucide-react'
import { eventKindLabel, formatClock, formatHMChinese, formatHMS } from '../../../../shared/ui/format'
import type { EventWithSegments, LogicalDay } from '../../../../shared/ui/types'

interface EventLedgerProps {
  day: LogicalDay | null
  events: EventWithSegments[]
}

export function EventLedger({ day, events }: EventLedgerProps) {
  const [expandedEvent, setExpandedEvent] = useState<string | null>(null)

  const totalStudySec = events.reduce((acc, e) => acc + e.event.total_study_sec, 0)
  const totalGameSec = events.reduce((acc, e) => acc + e.event.total_game_sec, 0)
  const settledTotal = (day?.success_event_count || 0) + (day?.failed_event_count || 0)
  const passRate = settledTotal > 0 ? Math.round(((day?.success_event_count || 0) / settledTotal) * 100) : 100

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-success-text" />
          当日自律事件账本（以事件为单位 · 1:1 成败判定）
        </h2>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="text-success-text">
            📖 总学习 <strong className="font-mono">{formatHMChinese(totalStudySec)}</strong>
          </span>
          <span className="text-brand-text">
            🎮 总游戏 <strong className="font-mono">{formatHMChinese(totalGameSec)}</strong>
          </span>
          <span className="ot-card px-2.5 py-0.5 rounded-full text-ink-secondary">
            事件达标率 <strong className="text-ink font-mono">{passRate}%</strong>（✅{' '}
            {day?.success_event_count || 0} / ❌ {day?.failed_event_count || 0}）
          </span>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="ot-card p-8 rounded-2xl text-center text-sm text-ink-secondary">
          当日尚未记录任何学习或游戏事件
        </div>
      ) : (
        <div className="space-y-2.5">
          {events.map(({ event: ev, segments }) => {
            const isExpanded = expandedEvent === ev.id
            const isSuccess = ev.status === 'SUCCESS'
            const isFailed = ev.status === 'FAILED'
            return (
              <div key={ev.id} className="ot-card rounded-2xl shadow-sm overflow-hidden">
                <button
                  onClick={() => setExpandedEvent(isExpanded ? null : ev.id)}
                  className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-subtle/60 transition"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {isSuccess ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success-soft text-success-text border border-success-border">
                          <CheckCircle2 className="w-3.5 h-3.5" /> 成功
                        </span>
                      ) : isFailed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-danger-soft text-danger-text border border-danger-border">
                          <XCircle className="w-3.5 h-3.5" /> 失败
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-warning-soft text-warning-text border border-warning-border">
                          {ev.status === 'RUNNING' ? '计时中' : '暂停待接力'}
                        </span>
                      )}
                      <span className="text-xs px-2 py-0.5 rounded-md bg-subtle text-ink-secondary">
                        {eventKindLabel(ev)}
                      </span>
                      <span className="font-semibold text-sm text-ink truncate">
                        {ev.game_title && `🎮 ${ev.game_title}`}
                        {ev.game_title && ev.study_title && '  ⇄  '}
                        {ev.study_title && `📖 ${ev.study_title}`}
                      </span>
                    </div>
                    <div className="text-xs text-ink-secondary font-mono">
                      创建于 {formatClock(ev.created_at)}
                      {ev.closed_at && ` · 完结于 ${formatClock(ev.closed_at)}`}
                      {ev.close_trigger === 'HARD_CUTOFF' && ' · 作息分界点一刀切结算'}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    {ev.total_game_sec > 0 && (
                      <div className="text-right">
                        <div className="text-[11px] text-brand-text flex items-center justify-end gap-1">
                          <Gamepad2 className="w-3 h-3" /> 游戏
                        </div>
                        <div className="font-mono text-sm font-bold text-ink">{formatHMS(ev.total_game_sec)}</div>
                      </div>
                    )}
                    {ev.total_study_sec > 0 && (
                      <div className="text-right">
                        <div className="text-[11px] text-success-text flex items-center justify-end gap-1">
                          <BookOpen className="w-3 h-3" /> 学习
                        </div>
                        <div className="font-mono text-sm font-bold text-ink">{formatHMS(ev.total_study_sec)}</div>
                      </div>
                    )}
                    <ChevronDown
                      className={`w-4 h-4 text-ink-muted transition-transform duration-200 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {segments && segments.length > 0 && (
                  <div className="ot-accordion" data-open={isExpanded}>
                    <div>
                      <div className="px-4 pb-4 pt-2 border-t border-line bg-subtle/60 space-y-1.5">
                        <div className="text-[11px] font-medium text-ink-secondary mb-1">跨设备计时切片明细</div>
                        {segments.map((seg) => (
                          <div
                            key={seg.id}
                            className="ot-card flex flex-wrap items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-semibold ${
                                  seg.phase === 'GAME' ? 'text-brand-text' : 'text-success-text'
                                }`}
                              >
                                {seg.phase === 'GAME' ? '🎮 游戏' : '📖 学习'}
                              </span>
                              <span className="text-ink">{seg.device_name || seg.device_id}</span>
                              <span className="text-ink-muted font-mono">
                                {formatClock(seg.start_at)} ~ {formatClock(seg.end_at)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 font-mono">
                              <span className="text-ink">{formatHMS(seg.duration_sec)}</span>
                              {seg.stop_reason && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-subtle text-ink-secondary">
                                  {seg.stop_reason}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
