import { cloneElement, useMemo, useState } from 'react'
import { ActivityCalendar, type Activity, type ThemeInput } from 'react-activity-calendar'
import 'react-activity-calendar/tooltips.css'
import { Flame } from 'lucide-react'
import { formatHMChinese } from '../../../../shared/ui/format'
import type { Theme } from '../../../../shared/ui/theme'
import type { CalendarDaySummary } from '../../../../shared/ui/types'

type MetricMode = 'study' | 'success' | 'device'

interface ActivityHeatmapProps {
  calendar: CalendarDaySummary[]
  selectedDate: string
  theme: Theme
  loading?: boolean
  onSelectDay: (dayDate: string) => void
}

const ORANGE_HEATMAP_THEME: ThemeInput = {
  light: ['#FFF3E6', '#FED7AA', '#FDBA74', '#FB923C', '#EA580C'],
  dark: ['#241F1B', '#4A2511', '#7C3210', '#C2410C', '#F97316'],
}

const METRIC_OPTIONS: { id: MetricMode; label: string }[] = [
  { id: 'study', label: '学习时长' },
  { id: 'success', label: '达标事件' },
  { id: 'device', label: '设备活跃' },
]

function formatISODateLocal(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function calcLevel(mode: MetricMode, row?: CalendarDaySummary): { count: number; level: number } {
  if (!row) return { count: 0, level: 0 }
  if (mode === 'study') {
    const mins = Math.round(row.total_study_sec / 60)
    if (mins <= 0) return { count: 0, level: 0 }
    if (mins < 30) return { count: mins, level: 1 }
    if (mins < 90) return { count: mins, level: 2 }
    if (mins < 180) return { count: mins, level: 3 }
    return { count: mins, level: 4 }
  }
  if (mode === 'success') {
    const n = row.success_event_count
    if (n <= 0) return { count: 0, level: 0 }
    return { count: n, level: Math.min(4, n) }
  }
  // device active time
  const mins = Math.round(row.total_device_sec / 60)
  if (mins <= 0) return { count: 0, level: 0 }
  if (mins < 120) return { count: mins, level: 1 }
  if (mins < 240) return { count: mins, level: 2 }
  if (mins < 420) return { count: mins, level: 3 }
  return { count: mins, level: 4 }
}

export function ActivityHeatmap({
  calendar,
  selectedDate,
  theme,
  loading = false,
  onSelectDay,
}: ActivityHeatmapProps) {
  const [metric, setMetric] = useState<MetricMode>('study')

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarDaySummary>()
    for (const row of calendar) {
      map.set(row.day_date, row)
    }
    return map
  }, [calendar])

  // Build full trailing 365-day series (GitHub Overview style)
  const activities = useMemo<Activity[]>(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const start = new Date(today)
    start.setDate(today.getDate() - 364)

    const list: Activity[] = []
    const cur = new Date(start)
    while (cur <= today) {
      const iso = formatISODateLocal(cur)
      const { count, level } = calcLevel(metric, byDate.get(iso))
      list.push({ date: iso, count, level })
      cur.setDate(cur.getDate() + 1)
    }
    return list
  }, [byDate, metric])

  const totalCountLabel = useMemo(() => {
    if (metric === 'study') {
      const totalSec = calendar.reduce((acc, r) => acc + r.total_study_sec, 0)
      return `近一年累计学习 ${formatHMChinese(totalSec)}`
    }
    if (metric === 'success') {
      return '近一年累计 {{count}} 个达标事件'
    }
    const totalSec = calendar.reduce((acc, r) => acc + r.total_device_sec, 0)
    return `近一年全设备累计活跃 ${formatHMChinese(totalSec)}`
  }, [calendar, metric])

  return (
    <section className="ot-card rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
          <Flame className="w-4 h-4 text-brand" />
          年度自律热力图（点击任意日期查看当日账本）
        </h2>

        <div
          className="ot-segment-track grid grid-cols-3 p-0.5 rounded-lg"
          role="tablist"
        >
          <div
            aria-hidden="true"
            className="ot-segment-indicator !rounded-md"
            style={{
              width: `calc((100% - 4px) / ${METRIC_OPTIONS.length})`,
              transform: `translateX(${Math.max(0, METRIC_OPTIONS.findIndex((o) => o.id === metric)) * 100}%)`,
            }}
          />
          {METRIC_OPTIONS.map((opt) => {
            const active = metric === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMetric(opt.id)}
                className={`ot-segment-tab px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  active ? '!text-brand-text' : ''
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="overflow-x-auto pb-1 flex justify-center">
        <ActivityCalendar
          className="ot-heatmap"
          data={activities}
          loading={loading && calendar.length === 0}
          colorScheme={theme}
          theme={ORANGE_HEATMAP_THEME}
          blockSize={12}
          blockMargin={4}
          blockRadius={3}
          fontSize={12}
          weekStart={1}
          showWeekdayLabels={['mon', 'wed', 'fri']}
          labels={{
            months: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
            weekdays: ['日', '一', '二', '三', '四', '五', '六'],
            totalCount: totalCountLabel,
            legend: { less: '少', more: '多' },
          }}
          tooltips={{
            activity: {
              withArrow: true,
              text: (activity) => {
                const row = byDate.get(activity.date)
                if (!row) return `${activity.date} · 暂无记录`
                return `${activity.date} · 学习 ${formatHMChinese(row.total_study_sec)} · 游戏 ${formatHMChinese(row.total_game_sec)} · ✅${row.success_event_count} ❌${row.failed_event_count}`
              },
            },
          }}
          renderBlock={(block, activity) => {
            const isSelected = activity.date === selectedDate
            return cloneElement(block, {
              onClick: () => onSelectDay(activity.date),
              style: {
                ...block.props.style,
                cursor: 'pointer',
                ...(isSelected
                  ? {
                      stroke: theme === 'dark' ? '#FDBA74' : '#9A3412',
                      strokeWidth: 2,
                    }
                  : {}),
              },
            })
          }}
        />
      </div>
    </section>
  )
}
