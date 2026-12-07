import { Component, type ErrorInfo, type ReactNode } from 'react'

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
    return { hasError: true, message: error.message || '页面渲染异常' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Web dashboard error:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-base text-ink flex items-center justify-center p-6">
          <div className="ot-card max-w-md w-full rounded-2xl p-6 text-center space-y-3">
            <h2 className="text-base font-bold text-danger-text">看板页面发生异常</h2>
            <p className="text-xs text-ink-secondary break-all">{this.state.message}</p>
            <button
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="ot-btn-primary px-4 py-2 rounded-xl text-sm"
            >
              重新加载
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
