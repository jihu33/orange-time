import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  Power,
  Server,
  Trash2,
} from 'lucide-react'
import {
  installerBridge,
  type InstallResult,
  type InstallerInfo,
  type ProgressEvent,
} from './bridge'

type Screen = 'install' | 'progress' | 'done' | 'uninstall' | 'uninstalled'

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="ot-switch shrink-0"
    >
      <span className="ot-switch-thumb" />
    </button>
  )
}

export default function App() {
  const [info, setInfo] = useState<InstallerInfo | null>(null)
  const [screen, setScreen] = useState<Screen>('install')
  const [installDir, setInstallDir] = useState('')
  const [autoStart, setAutoStart] = useState(true)
  const [createShortcut, setCreateShortcut] = useState(true)
  const [launchAfter, setLaunchAfter] = useState(true)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [port, setPort] = useState('9003')
  const [allowLAN, setAllowLAN] = useState(false)
  const [removeUserData, setRemoveUserData] = useState(false)

  const [progress, setProgress] = useState<ProgressEvent>({
    step: 'prepare',
    percent: 0,
    message: '准备中...',
  })
  const [result, setResult] = useState<InstallResult | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    installerBridge.getInfo().then((data) => {
      setInfo(data)
      setInstallDir(data.existing_install_dir || data.default_install_dir)
      setAutoStart(data.default_auto_start)
      setPort(data.default_port || '9003')
      if (data.uninstall_mode) {
        setScreen('uninstall')
      }
    })
    return installerBridge.onProgress((ev) => {
      setProgress(ev)
    })
  }, [])

  async function handleBrowse() {
    const picked = await installerBridge.pickDirectory(installDir)
    if (picked) {
      setInstallDir(picked)
    }
  }

  async function handleInstall() {
    setErrorMsg(null)
    setBusy(true)
    setProgress({ step: 'prepare', percent: 8, message: '准备安装环境...' })
    setScreen('progress')
    try {
      const res = await installerBridge.install({
        install_dir: installDir.trim(),
        auto_start: autoStart,
        port: port.trim() || '9003',
        allow_lan: allowLAN,
        create_desktop_shortcut: createShortcut,
        launch_after: launchAfter,
      })
      setResult(res)
      setScreen('done')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
      setScreen('install')
    } finally {
      setBusy(false)
    }
  }

  async function handleUninstall() {
    setErrorMsg(null)
    setBusy(true)
    setProgress({ step: 'stop', percent: 15, message: '正在卸载 Orange-Time...' })
    setScreen('progress')
    try {
      await installerBridge.uninstall({
        install_dir: installDir.trim(),
        remove_user_data: removeUserData,
      })
      setScreen('uninstalled')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
      setScreen('uninstall')
    } finally {
      setBusy(false)
    }
  }

  const isWindows = info?.os === 'windows'

  return (
    <div className="h-full flex flex-col bg-base text-ink">
      {/* Header */}
      <header className="px-6 pt-6 pb-4 border-b border-line bg-surface/80 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-white font-bold text-xl flex items-center justify-center shadow-sm">
            OT
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-ink">Orange-Time</h1>
            <p className="text-xs text-ink-secondary">
              {screen === 'uninstall' || screen === 'uninstalled'
                ? '卸载桌面端与本地服务端'
                : '一键安装桌面端与本地服务端（开箱即连）'}
            </p>
          </div>
        </div>
        {info?.is_installed && (screen === 'install' || screen === 'uninstall') && (
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null)
              setScreen(screen === 'install' ? 'uninstall' : 'install')
            }}
            className="text-xs font-medium text-ink-secondary hover:text-brand transition-colors cursor-pointer"
          >
            {screen === 'install' ? '切换到卸载' : '返回安装'}
          </button>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
        {info && !info.os_compatible && (
          <div className="rounded-xl border border-danger/30 bg-danger/10 p-3 flex items-start gap-2.5 text-xs text-danger">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{info.os_warning}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-danger/30 bg-danger/10 p-3 flex items-start gap-2.5 text-xs text-danger">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-all">{errorMsg}</span>
          </div>
        )}

        {screen === 'install' && (
          <>
            {/* Install Directory */}
            <section className="rounded-2xl bg-surface border border-line p-4 space-y-2.5 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <HardDrive className="w-4 h-4 text-brand" />
                <span>安装目录</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={installDir}
                  onChange={(e) => setInstallDir(e.target.value)}
                  className="ot-input flex-1 px-3 py-2 rounded-xl text-xs font-mono"
                  placeholder="选择安装路径"
                />
                <button
                  type="button"
                  onClick={handleBrowse}
                  className="ot-btn-secondary px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  浏览
                </button>
              </div>
              <p className="text-[11px] text-ink-muted">
                将同时安装 Orange-Time 桌面端与本地服务端；历史账本数据保存在系统用户目录，升级不丢失。
              </p>
            </section>

            {/* Startup & Shortcut Options */}
            <section className="rounded-2xl bg-surface border border-line p-4 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Power className="w-4 h-4 text-brand mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-ink">开机自动启动</div>
                    <div className="text-[11px] text-ink-muted">
                      开机后自动静默运行本地服务端与桌面挂件
                    </div>
                  </div>
                </div>
                <ToggleSwitch checked={autoStart} onChange={setAutoStart} label="开机自动启动" />
              </div>

              {isWindows && (
                <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-line/70">
                  <div>
                    <div className="text-xs font-medium text-ink">创建桌面快捷方式</div>
                    <div className="text-[11px] text-ink-muted">同时在开始菜单添加快捷入口</div>
                  </div>
                  <ToggleSwitch
                    checked={createShortcut}
                    onChange={setCreateShortcut}
                    label="创建桌面快捷方式"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-line/70">
                <div>
                  <div className="text-xs font-medium text-ink">安装完成后立即启动</div>
                  <div className="text-[11px] text-ink-muted">
                    自动连接本地服务（默认 00:00 切日）
                  </div>
                </div>
                <ToggleSwitch
                  checked={launchAfter}
                  onChange={setLaunchAfter}
                  label="安装完成后立即启动"
                />
              </div>
            </section>

            {/* Collapsible Advanced Options */}
            <section className="rounded-2xl bg-surface border border-line overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Server className="w-3.5 h-3.5 text-ink-muted" />
                  高级选项（本地服务端口与局域网访问）
                </span>
                {showAdvanced ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              {showAdvanced && (
                <div className="px-4 pb-4 pt-1 space-y-3 border-t border-line/70">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-ink">本地服务端端口</div>
                      <div className="text-[11px] text-ink-muted">默认 9003，无冲突无需修改</div>
                    </div>
                    <input
                      type="text"
                      value={port}
                      onChange={(e) => setPort(e.target.value)}
                      className="ot-input w-24 px-2.5 py-1.5 rounded-lg text-xs font-mono text-center"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-line/70">
                    <div>
                      <div className="text-xs font-medium text-ink">允许局域网设备访问</div>
                      <div className="text-[11px] text-ink-muted">
                        关闭仅本机 127.0.0.1 可访问；开启后可供 iPhone 快捷指令同步
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={allowLAN}
                      onChange={setAllowLAN}
                      label="允许局域网设备访问"
                    />
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {screen === 'progress' && (
          <div className="h-full flex flex-col items-center justify-center py-10 space-y-5">
            <Loader2 className="w-10 h-10 text-brand animate-spin" />
            <div className="w-full space-y-2">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="text-ink">{progress.message}</span>
                <span className="font-mono text-brand">{progress.percent}%</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-subtle overflow-hidden">
                <div
                  className="h-full bg-brand rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(5, progress.percent))}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {screen === 'done' && result && (
          <div className="space-y-4 py-2">
            <div className="flex flex-col items-center text-center space-y-2 pt-2">
              <CheckCircle2 className="w-12 h-12 text-emerald-500" />
              <h2 className="text-base font-bold text-ink">Orange-Time 安装成功</h2>
              <p className="text-xs text-ink-secondary">
                桌面端与本地服务端已自动完成配对，默认每日 00:00 切日结算。
              </p>
            </div>

            <div className="rounded-2xl bg-surface border border-line p-4 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted shrink-0">安装位置</span>
                <span className="font-mono text-ink truncate">{result.install_dir}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted shrink-0">本地看板地址</span>
                <span className="font-mono text-brand">{result.dashboard_url}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted shrink-0">开机启动</span>
                <span className="text-ink">{result.auto_start ? '已开启' : '未开启'}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => installerBridge.openDashboard(result.dashboard_url)}
              className="w-full ot-btn-secondary py-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              在浏览器中打开本地 Web 统计看板
            </button>
          </div>
        )}

        {screen === 'uninstall' && (
          <div className="space-y-4">
            <section className="rounded-2xl bg-surface border border-line p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Trash2 className="w-4 h-4 text-danger" />
                <span>将要移除的程序目录</span>
              </div>
              <input
                type="text"
                value={installDir}
                onChange={(e) => setInstallDir(e.target.value)}
                className="ot-input w-full px-3 py-2 rounded-xl text-xs font-mono"
              />
              <p className="text-[11px] text-ink-muted">
                卸载将自动停止运行中的桌面端与本地服务端，并清理开机启动项与快捷方式。
              </p>
            </section>

            <section className="rounded-2xl bg-surface border border-line p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-ink">同时删除本地历史统计数据</div>
                <div className="text-[11px] text-ink-muted">
                  默认关闭以保留历史账本记录，重新安装后可无缝恢复
                </div>
              </div>
              <ToggleSwitch
                checked={removeUserData}
                onChange={setRemoveUserData}
                label="同时删除本地历史统计数据"
              />
            </section>
          </div>
        )}

        {screen === 'uninstalled' && (
          <div className="flex flex-col items-center justify-center text-center py-10 space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-500" />
            <h2 className="text-base font-bold text-ink">已卸载 Orange-Time</h2>
            <p className="text-xs text-ink-secondary">
              {removeUserData
                ? '程序文件、开机启动项及本地历史数据均已清理完成。'
                : '程序文件与开机启动项已清理，历史账本数据已保留在用户配置目录中。'}
            </p>
          </div>
        )}
      </main>

      {/* Footer Actions */}
      <footer className="px-6 py-4 border-t border-line bg-surface/80 flex items-center justify-end gap-2.5">
        {screen === 'install' && (
          <>
            <button
              type="button"
              onClick={() => installerBridge.quit()}
              className="ot-btn-secondary px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={busy || !installDir.trim() || (info ? !info.os_compatible : false)}
              onClick={handleInstall}
              className="ot-btn-primary px-5 py-2 rounded-xl text-xs font-semibold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {info?.is_installed ? '覆盖升级安装' : '一键安装'}
            </button>
          </>
        )}

        {screen === 'uninstall' && (
          <>
            <button
              type="button"
              onClick={() => installerBridge.quit()}
              className="ot-btn-secondary px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleUninstall}
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-danger text-white hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              确认卸载
            </button>
          </>
        )}

        {(screen === 'done' || screen === 'uninstalled') && (
          <button
            type="button"
            onClick={() => installerBridge.quit()}
            className="ot-btn-primary px-6 py-2 rounded-xl text-xs font-semibold shadow-sm cursor-pointer"
          >
            完成
          </button>
        )}
      </footer>
    </div>
  )
}
