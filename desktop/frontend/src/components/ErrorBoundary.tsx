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
    return { hasError: true, message: error.message || '界面渲染异常' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Desktop UI error:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-full w-full p-4 flex flex-col items-center justify-center gap-3 bg-base rounded-2xl border border-line text-center">
          <div className="text-xs font-semibold text-danger-text">界面发生异常</div>
          <div className="text-[11px] text-ink-secondary break-all">{this.state.message}</div>
          <button
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="ot-btn-primary px-3 py-1.5 rounded-lg text-xs"
          >
            重新加载
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
