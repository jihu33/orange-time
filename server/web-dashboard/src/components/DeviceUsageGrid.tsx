import { Clock, Laptop, Monitor, Smartphone } from 'lucide-react'
import { formatHMChinese } from '../../../../shared/ui/format'
import type { DeviceDailyUsage } from '../../../../shared/ui/types'

interface DeviceUsageGridProps {
  usages: DeviceDailyUsage[]
}

export function DeviceUsageGrid({ usages }: DeviceUsageGridProps) {
  const totalDeviceSec = usages.reduce((acc, u) => acc + u.active_sec, 0)

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
          <Clock className="w-4 h-4 text-brand" />
          全设备当日活跃总时长（电脑后台静默统计 + iPhone 屏幕时间）
        </h2>
        <span className="text-xs text-ink-secondary">
          全设备合计：<strong className="text-ink font-mono">{formatHMChinese(totalDeviceSec)}</strong>
        </span>
      </div>

      {usages.length === 0 ? (
        <div className="ot-card p-6 rounded-2xl text-center text-sm text-ink-secondary">
          当日暂无设备活跃时长上报（桌面客户端开机运行或 iPhone 快捷指令分享后将自动出现在此处）
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {usages.map((u) => {
            const pct = totalDeviceSec > 0 ? Math.round((u.active_sec / totalDeviceSec) * 100) : 0
            const isIOS = u.os_type === 'ios'
            const isMac = u.os_type === 'macos'
            return (
              <div key={u.id} className="ot-card p-4 rounded-2xl shadow-sm flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {isIOS ? (
                      <Smartphone className="w-4 h-4 text-brand" />
                    ) : isMac ? (
                      <Laptop className="w-4 h-4 text-ink-secondary" />
                    ) : (
                      <Monitor className="w-4 h-4 text-success-text" />
                    )}
                    <span className="font-semibold text-sm text-ink">{u.device_name || u.device_id}</span>
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-subtle text-ink-secondary">
                    {u.source === 'IOS_SHORTCUT' ? 'iPhone 截屏同步' : '后台静默采集'}
                  </span>
                </div>
                <div className="text-2xl font-bold font-mono text-ink">{formatHMChinese(u.active_sec)}</div>
                <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(4, pct)}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
