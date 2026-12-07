import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || '看板渲染发生异常' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Orange-Time Web Dashboard Error:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full p-6 flex items-center justify-center bg-base text-ink">
          <div className="ot-card max-w-md w-full rounded-2xl p-6 text-center space-y-4 shadow-lg">
            <div className="w-11 h-11 rounded-2xl bg-danger-soft border border-danger-border text-danger-text mx-auto flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-ink">时间账本界面发生异常</h1>
              <p className="text-xs text-ink-secondary break-all">{this.state.message}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' })
                window.location.reload()
              }}
              className="ot-btn-primary px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              刷新页面
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
