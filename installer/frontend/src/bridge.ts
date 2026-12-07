import { Call, Events } from '@wailsio/runtime'

const SERVICE_PREFIX = 'orange-time/installer/internal/ui.InstallerService.'

export interface InstallerInfo {
  os: string
  arch: string
  default_install_dir: string
  existing_install_dir: string
  is_installed: boolean
  uninstall_mode: boolean
  os_compatible: boolean
  os_warning: string
  has_payloads: boolean
  default_port: string
  default_auto_start: boolean
}

export interface InstallOptions {
  install_dir: string
  auto_start: boolean
  port: string
  allow_lan: boolean
  create_desktop_shortcut: boolean
  launch_after: boolean
}

export interface UninstallOptions {
  install_dir: string
  remove_user_data: boolean
}

export interface ProgressEvent {
  step: string
  percent: number
  message: string
}

export interface InstallResult {
  install_dir: string
  config_dir: string
  dashboard_url: string
  port: string
  auto_start: boolean
}

function isWailsEnv(): boolean {
  return typeof window !== 'undefined' && Boolean((window as unknown as Record<string, unknown>)._wails)
}

export const installerBridge = {
  async getInfo(): Promise<InstallerInfo> {
    if (!isWailsEnv()) {
      return {
        os: 'windows',
        arch: 'amd64',
        default_install_dir: 'C:\\Users\\Demo\\AppData\\Local\\Programs\\Orange-Time',
        existing_install_dir: '',
        is_installed: false,
        uninstall_mode: false,
        os_compatible: true,
        os_warning: '',
        has_payloads: true,
        default_port: '9003',
        default_auto_start: true,
      }
    }
    return await Call.ByName(SERVICE_PREFIX + 'GetInfo')
  },

  async pickDirectory(initialDir: string): Promise<string> {
    if (!isWailsEnv()) return initialDir
    return await Call.ByName(SERVICE_PREFIX + 'PickDirectory', initialDir)
  },

  async install(opts: InstallOptions): Promise<InstallResult> {
    if (!isWailsEnv()) {
      return {
        install_dir: opts.install_dir,
        config_dir: 'C:\\Users\\Demo\\AppData\\Roaming\\OrangeTime',
        dashboard_url: `http://127.0.0.1:${opts.port || '9003'}`,
        port: opts.port || '9003',
        auto_start: opts.auto_start,
      }
    }
    return await Call.ByName(SERVICE_PREFIX + 'Install', opts)
  },

  async uninstall(opts: UninstallOptions): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'Uninstall', opts)
  },

  async openDashboard(url: string): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'OpenDashboard', url)
  },

  async quit(): Promise<void> {
    if (!isWailsEnv()) return
    await Call.ByName(SERVICE_PREFIX + 'Quit')
  },

  onProgress(handler: (ev: ProgressEvent) => void): () => void {
    if (!isWailsEnv()) return () => {}
    return Events.On('installer:progress', (ev: { data?: ProgressEvent }) => {
      if (ev?.data) handler(ev.data)
    })
  },
}
