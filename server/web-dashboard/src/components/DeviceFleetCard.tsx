import { Laptop, Monitor, PlusCircle, Smartphone } from 'lucide-react'
import { formatHMChinese } from '../../../../shared/ui/format'
import type { Device, DeviceDailyUsage, OSType } from '../types'
import {
  formatDurationSmart,
  formatRelativeAgo,
  usageSourceLabel,
} from '../utils/ledger'

interface DeviceFleetCardProps {
  usages: DeviceDailyUsage[]
  devices: Device[]
  syncedNowMs: number
  onOpenIPhoneSync: () => void
}

interface MergedDeviceRow {
  deviceId: string
  name: string
  osType: OSType
  activeSec: number
  source: string
  lastTimestamp: string
  isOnlineNow: boolean
}

function DeviceOSIcon({ os }: { os: OSType }) {
  if (os === 'ios') return <Smartphone className="w-4 h-4 text-device-ios" />
  if (os === 'macos') return <Laptop className="w-4 h-4 text-device-mac" />
  return <Monitor className="w-4 h-4 text-device-win" />
}

export function DeviceFleetCard({
  usages,
  devices,
  syncedNowMs,
  onOpenIPhoneSync,
}: DeviceFleetCardProps) {
  const deviceMap = new Map<string, Device>()
  for (const d of devices) {
    deviceMap.set(d.id, d)
  }

  const rowsMap = new Map<string, MergedDeviceRow>()

  for (const u of usages) {
    const dev = deviceMap.get(u.device_id)
    const osType: OSType = u.os_type || dev?.os_type || (u.source === 'IOS_SHORTCUT' ? 'ios' : 'windows')
    const lastTs = dev?.last_seen_at || u.updated_at
    const seenMs = new Date(lastTs).getTime()
    const isOnlineNow = osType !== 'ios' && !Number.isNaN(seenMs) && syncedNowMs - seenMs < 150_000

    rowsMap.set(u.device_id, {
      deviceId: u.device_id,
      name: u.device_name || dev?.name || u.device_id,
      osType,
      activeSec: u.active_sec,
      source: u.source,
      lastTimestamp: u.updated_at || lastTs,
      isOnlineNow,
    })
  }

  // Include registered devices that have 0 usage on the selected day so the device matrix stays complete
  for (const d of devices) {
    if (rowsMap.has(d.id)) continue
    const seenMs = new Date(d.last_seen_at).getTime()
    const isOnlineNow = d.os_type !== 'ios' && !Number.isNaN(seenMs) && syncedNowMs - seenMs < 150_000
    rowsMap.set(d.id, {
      deviceId: d.id,
      name: d.name,
      osType: d.os_type,
      activeSec: 0,
      source: d.os_type === 'ios' ? 'IOS_SHORTCUT' : 'DESKTOP_BG_PROBE',
      lastTimestamp: d.last_seen_at,
      isOnlineNow,
    })
  }

  const rows = Array.from(rowsMap.values()).sort((a, b) => b.activeSec - a.activeSec)
  const maxActiveSec = Math.max(1, ...rows.map((r) => r.activeSec))
  const hasIPhoneUsageToday = usages.some((u) => u.os_type === 'ios' || u.source === 'IOS_SHORTCUT')

  return (
    <section className="ot-card rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-ink">家庭设备活跃矩阵</h2>
          <p className="text-[11px] text-ink-secondary">
            各终端真实开机/亮屏活跃时长并列展示
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenIPhoneSync}
          className="ot-btn-outline px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1"
        >
          <Smartphone className="w-3 h-3" />
          {hasIPhoneUsageToday ? '更新手机' : '同步手机'}
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl bg-subtle border border-line p-5 text-center text-xs text-ink-secondary">
          暂无已注册设备，启动桌面客户端或同步 iPhone 屏幕时间后自动呈现
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((r) => {
            const barColor =
              r.osType === 'ios'
                ? 'bg-device-ios'
                : r.osType === 'macos'
                  ? 'bg-device-mac'
                  : 'bg-device-win'
            const chipBg =
              r.osType === 'ios'
                ? 'bg-device-ios-soft'
                : r.osType === 'macos'
                  ? 'bg-device-mac-soft'
                  : 'bg-device-win-soft'

            return (
              <div
                key={r.deviceId}
                className="rounded-xl bg-subtle/70 border border-line p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-xl ${chipBg} flex items-center justify-center shrink-0`}>
                      <DeviceOSIcon os={r.osType} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-ink truncate">{r.name}</span>
                        {r.isOnlineNow && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-success-text shrink-0"
                            title="设备当前在线"
                          />
                        )}
                      </div>
                      <div className="text-[10px] text-ink-muted flex items-center gap-1.5">
                        <span>{usageSourceLabel(r.source)}</span>
                        <span>·</span>
                        <span>{formatRelativeAgo(r.lastTimestamp, syncedNowMs)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold font-mono tabular-nums text-ink">
                      {r.activeSec > 0 ? formatDurationSmart(r.activeSec) : '0m'}
                    </div>
                    {r.activeSec > 0 && (
                      <div className="text-[10px] text-ink-muted">
                        {formatHMChinese(r.activeSec)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="h-1.5 rounded-full bg-surface border border-line overflow-hidden">
                  <div
                    className={`h-full ${barColor} rounded-full transition-all duration-500`}
                    style={{
                      width: `${r.activeSec > 0 ? Math.max(4, (r.activeSec / maxActiveSec) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}

      {!hasIPhoneUsageToday && (
        <button
          type="button"
          onClick={onOpenIPhoneSync}
          className="w-full rounded-xl border border-dashed border-brand-border bg-brand-soft/40 hover:bg-brand-soft/75 px-3 py-2.5 text-xs text-brand-text font-medium flex items-center justify-center gap-1.5 transition-colors"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          本作息日尚未同步 iPhone 屏幕时间，点击补录或查看快捷指令
        </button>
      )}
    </section>
  )
}
