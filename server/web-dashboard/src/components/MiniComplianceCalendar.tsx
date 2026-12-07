import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Flame } from 'lucide-react'
import type { CalendarDaySummary } from '../types'
import {
  computePeriodMetrics,
  formatDurationSmart,
  formatISODateLocal,
  parseISODateLocal,
} from '../utils/ledger'

interface MiniComplianceCalendarProps {
  calendarDays: CalendarDaySummary[]
  selectedDate: string
  todayDate: string
  onSelectDate: (dayDate: string) => void
  onOpenFullAnalytics: () => void
}

const WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日']

export function MiniComplianceCalendar({
  calendarDays,
  selectedDate,
  todayDate,
  onSelectDate,
  onOpenFullAnalytics,
}: MiniComplianceCalendarProps) {
  const [cursorMonth, setCursorMonth] = useState(() => {
    const base = selectedDate ? parseISODateLocal(selectedDate) : new Date()
    return new Date(base.getFullYear(), base.getMonth(), 1)
  })

  useEffect(() => {
    if (!selectedDate) return
    const d = parseISODateLocal(selectedDate)
    setCursorMonth((prev) => {
      if (prev.getFullYear() === d.getFullYear() && prev.getMonth() === d.getMonth()) return prev
      return new Date(d.getFullYear(), d.getMonth(), 1)
    })
  }, [selectedDate])

  const dayLookup = useMemo(() => {
    const m = new Map<string, CalendarDaySummary>()
    for (const d of calendarDays) {
      m.set(d.day_date, d)
    }
    return m
  }, [calendarDays])

  const metrics30 = useMemo(() => computePeriodMetrics(calendarDays, 30), [calendarDays])

  const { yearLabel, cells } = useMemo(() => {
    const year = cursorMonth.getFullYear()
    const month = cursorMonth.getMonth()
    const firstDay = new Date(year, month, 1)
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
    const startOffset = (firstDay.getDay() + 6) % 7

    const list: { dateStr: string | null; dayNum: number }[] = []
    for (let i = 0; i < startOffset; i++) {
      list.push({ dateStr: null, dayNum: 0 })
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day)
      list.push({ dateStr: formatISODateLocal(d), dayNum: day })
    }

    return {
      yearLabel: `${year}年${month + 1}月`,
      cells: list,
    }
  }, [cursorMonth])

  return (
    <section className="ot-card rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <CalendarDays className="w-4 h-4 text-brand-text" />
          <h2 className="text-sm font-bold text-ink">月度自律日历</h2>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setCursorMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
            }
            className="ot-icon-btn p-1 rounded-lg"
            title="上个月"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-semibold font-mono text-ink px-1.5">{yearLabel}</span>
          <button
            type="button"
            onClick={() =>
              setCursorMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
            }
            className="ot-icon-btn p-1 rounded-lg"
            title="下个月"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Weekday Headers */}
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-ink-muted">
        {WEEK_HEADERS.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell, idx) => {
          if (!cell.dateStr) {
            return <div key={`pad-${idx}`} className="h-9" />
          }
          const summary = dayLookup.get(cell.dateStr)
          const isSelected = cell.dateStr === selectedDate
          const isToday = cell.dateStr === todayDate
          const isFuture = Boolean(todayDate && cell.dateStr > todayDate)

          const succ = summary?.success_event_count ?? 0
          const fail = summary?.failed_event_count ?? 0
          const hasDeviceOnly = succ + fail === 0 && (summary?.total_device_sec ?? 0) > 0

          let cellTone = 'bg-subtle/45 text-ink-secondary hover:bg-hover'
          let dotClass = ''

          if (fail > 0) {
            cellTone = 'bg-danger-soft text-danger-text font-semibold hover:opacity-90'
            dotClass = 'bg-danger-text'
          } else if (succ > 0) {
            cellTone = 'bg-success-soft text-success-text font-semibold hover:opacity-90'
            dotClass = 'bg-success-text'
          } else if (hasDeviceOnly) {
            dotClass = 'bg-ink-muted'
          }

          return (
            <button
              key={cell.dateStr}
              type="button"
              disabled={isFuture}
              onClick={() => cell.dateStr && onSelectDate(cell.dateStr)}
              title={
                summary
                  ? `${cell.dateStr} · 成功 ${succ} / 失败 ${fail} · 学习 ${formatDurationSmart(summary.total_study_sec)}`
                  : cell.dateStr
              }
              className={`relative h-9 rounded-xl text-xs font-mono flex flex-col items-center justify-center transition-all ${
                isFuture ? 'opacity-30 cursor-not-allowed text-ink-muted' : cellTone
              } ${
                isSelected
                  ? 'ring-2 ring-brand font-bold shadow-2xs'
                  : isToday
                    ? 'border border-brand-border'
                    : 'border border-transparent'
              }`}
            >
              <span>{cell.dayNum}</span>
              {dotClass && <span className={`w-1 h-1 rounded-full mt-0.5 ${dotClass}`} />}
            </button>
          )
        })}
      </div>

      {/* Legend & Streak Footer */}
      <div className="pt-2.5 border-t border-line flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2.5 text-ink-secondary">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-success-text" /> 全胜
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-danger-text" /> 破戒
          </span>
          <span className="inline-flex items-center gap-1 text-brand-text font-semibold">
            <Flame className="w-3 h-3" /> 连胜 {metrics30.zeroFailStreak} 天
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenFullAnalytics}
          className="text-brand-text hover:underline font-medium"
        >
          周期趋势 →
        </button>
      </div>
    </section>
  )
}
