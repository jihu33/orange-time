import { BookOpen, Gamepad2, Play } from 'lucide-react'
import type { Phase } from '../types'

interface StandbyViewProps {
  phase: Phase
  isOffline: boolean
  titleInput: string
  recentChips: string[]
  busy: boolean
  onSelectPhase: (p: Phase) => void
  onChangeTitle: (v: string) => void
  onStart: () => void
}

export function StandbyView({
  phase,
  isOffline,
  titleInput,
  recentChips,
  busy,
  onSelectPhase,
  onChangeTitle,
  onStart,
}: StandbyViewProps) {
  return (
    <div className="flex-1 p-3.5 flex flex-col justify-between gap-3 overflow-y-auto">
      <div className="space-y-3">
        <div className="ot-segment-track grid grid-cols-2 gap-1.5 p-1 rounded-xl">
          <button
            onClick={() => onSelectPhase('STUDY')}
            className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              phase === 'STUDY' || isOffline ? 'ot-segment-tab-active' : 'ot-segment-tab'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" /> 学习
          </button>
          <button
            onClick={() => !isOffline && onSelectPhase('GAME')}
            disabled={isOffline}
            className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              !isOffline && phase === 'GAME'
                ? 'ot-segment-tab-active'
                : isOffline
                  ? 'text-ink-muted cursor-not-allowed'
                  : 'ot-segment-tab'
            }`}
            title={isOffline ? '外出离线模式仅记录学习时长' : '开始游戏计时'}
          >
            <Gamepad2 className="w-3.5 h-3.5" /> 游戏
          </button>
        </div>

        <div className="space-y-1.5">
          <input
            type="text"
            value={titleInput}
            onChange={(e) => onChangeTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onStart()}
            placeholder={
              isOffline || phase === 'STUDY'
                ? '输入学习事件（如 Go 并发、算法题）...'
                : '输入游戏名称（如 CS2、黑神话）...'
            }
            className="ot-input px-3 py-2.5 rounded-xl text-sm"
          />
          {recentChips.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {recentChips.slice(0, 6).map((t) => (
                <button
                  key={t}
                  onClick={() => onChangeTitle(t)}
                  className="ot-btn-secondary px-2 py-0.5 rounded-md text-[11px]"
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <button
        onClick={onStart}
        disabled={busy}
        className="ot-btn-primary w-full py-3 rounded-xl text-sm flex items-center justify-center gap-2 shadow-sm"
      >
        <Play className="w-4 h-4 fill-current" />
        {isOffline ? '开始离线学习' : phase === 'STUDY' ? '开始学习计时' : '开始游戏计时'}
      </button>
    </div>
  )
}
