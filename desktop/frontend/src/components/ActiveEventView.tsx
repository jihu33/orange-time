import { AlertTriangle, ArrowRightLeft, BookOpen, CheckCircle2, Gamepad2, Pause } from 'lucide-react'
import { formatHMS } from '../../../../shared/ui/format'
import type { EventSegment, Phase, TimeEvent } from '../types'
import type { LiveTimers } from '../hooks/useLiveTimers'

interface ActiveEventViewProps {
  activeEvent: TimeEvent
  activeSegment: EventSegment | null
  liveTimers: LiveTimers
  remainingStudyNeeded: number
  isCompliantNow: boolean
  isOwnedByMe: boolean
  activeOwnerName: string
  isOffline: boolean
  titleInput: string
  busy: boolean
  onChangeTitle: (v: string) => void
  onPause: () => void
  onRelay: (phase: Phase) => void
  onFinish: () => void
}

export function ActiveEventView({
  activeEvent,
  activeSegment,
  liveTimers,
  remainingStudyNeeded,
  isCompliantNow,
  isOwnedByMe,
  activeOwnerName,
  isOffline,
  titleInput,
  busy,
  onChangeTitle,
  onPause,
  onRelay,
  onFinish,
}: ActiveEventViewProps) {
  return (
    <div className="flex-1 p-3.5 flex flex-col justify-between gap-2.5 overflow-y-auto">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-ink truncate">
            {activeEvent.game_title && `🎮 ${activeEvent.game_title}`}
            {activeEvent.game_title && activeEvent.study_title && '  ⇄  '}
            {activeEvent.study_title && `📖 ${activeEvent.study_title}`}
          </span>
          {isCompliantNow ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-success-soft text-success-text shrink-0">
              已达标 ✅
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-danger-soft text-danger-text shrink-0">
              差 {formatHMS(remainingStudyNeeded)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div
            className={`p-2.5 rounded-xl border transition-all duration-200 ${
              activeSegment?.phase === 'GAME' ? 'bg-brand-soft border-brand-border shadow-sm' : 'ot-card'
            }`}
          >
            <div className="text-[10px] text-brand-text flex items-center gap-1">
              <Gamepad2 className="w-3 h-3" /> 游戏时长
              {activeSegment && !activeSegment.end_at && activeSegment.phase === 'GAME' && (
                <span className="w-1.5 h-1.5 rounded-full bg-current ot-live-dot ml-auto" />
              )}
            </div>
            <div className="font-mono text-lg font-bold tabular-nums text-ink mt-0.5">
              {formatHMS(liveTimers.gameSec)}
            </div>
          </div>
          <div
            className={`p-2.5 rounded-xl border transition-all duration-200 ${
              activeSegment?.phase === 'STUDY' ? 'bg-brand-soft border-brand-border shadow-sm' : 'ot-card'
            }`}
          >
            <div className="text-[10px] text-success-text flex items-center gap-1">
              <BookOpen className="w-3 h-3" /> 学习时长
              {activeSegment && !activeSegment.end_at && activeSegment.phase === 'STUDY' && (
                <span className="w-1.5 h-1.5 rounded-full bg-current ot-live-dot ml-auto" />
              )}
            </div>
            <div className="font-mono text-lg font-bold tabular-nums text-ink mt-0.5">
              {formatHMS(liveTimers.studySec)}
            </div>
          </div>
        </div>

        {activeSegment && !isOwnedByMe && (
          <div className="px-2.5 py-1.5 rounded-lg bg-warning-soft border border-warning-border text-[11px] text-warning-text flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>当前正由「{activeOwnerName}」计时，点击下方按钮可手动接管互斥锁</span>
          </div>
        )}

        {(!activeSegment || !isOwnedByMe || !activeEvent.study_title || !activeEvent.game_title) && (
          <input
            type="text"
            value={titleInput}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="接力/切换时可补充学习或游戏名称..."
            className="ot-input px-2.5 py-1.5 rounded-lg text-xs"
          />
        )}
      </div>

      <div className="space-y-1.5">
        {isOwnedByMe && activeSegment ? (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={onPause}
              disabled={busy}
              className="ot-btn-secondary py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Pause className="w-3.5 h-3.5" /> 暂停 / 待接力
            </button>
            {!isOffline ? (
              <button
                onClick={() => onRelay(activeSegment.phase === 'GAME' ? 'STUDY' : 'GAME')}
                disabled={busy}
                className="ot-btn-primary py-2 rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                {activeSegment.phase === 'GAME' ? '转学习补齐' : '转游戏'}
              </button>
            ) : (
              <div className="py-2 rounded-xl bg-subtle text-ink-muted text-[11px] flex items-center justify-center">
                离线纯学习中
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => onRelay('STUDY')}
              disabled={busy}
              className="ot-btn-primary py-2 rounded-xl text-xs flex items-center justify-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5" />
              {activeSegment ? '接管并学习' : '继续 / 接力学习'}
            </button>
            <button
              onClick={() => !isOffline && onRelay('GAME')}
              disabled={busy || isOffline}
              className={`py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 ${
                isOffline ? 'bg-subtle text-ink-muted cursor-not-allowed' : 'ot-btn-secondary'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              {activeSegment ? '接管并游戏' : '继续 / 接力游戏'}
            </button>
          </div>
        )}

        <button
          onClick={onFinish}
          disabled={busy}
          className={`w-full py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition ${
            isCompliantNow
              ? 'bg-success-soft hover:opacity-90 border-success-border text-success-text'
              : 'bg-danger-soft hover:opacity-90 border-danger-border text-danger-text'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {isCompliantNow ? '完结事件（记为成功 ✅）' : '完结事件（未达标将记为失败 ❌）'}
        </button>
      </div>
    </div>
  )
}
