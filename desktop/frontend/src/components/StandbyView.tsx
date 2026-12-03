import { useMemo, useState } from 'react'
import { WheelPicker, WheelPickerWrapper, type WheelPickerOption } from '@ncdai/react-wheel-picker'
import { Gamepad2, Play, SlidersHorizontal, Timer } from 'lucide-react'
import type { Phase } from '../types'
import { STUDY_PRESET_MINUTES } from '../utils/studyTarget'
import { SegmentedControl } from './SegmentedControl'

interface StandbyViewProps {
  phase: Phase
  isOffline: boolean
  titleInput: string
  recentChips: string[]
  studyMinutes: number
  busy: boolean
  onSelectPhase: (p: Phase) => void
  onChangeStudyMinutes: (minutes: number) => void
  onChangeTitle: (v: string) => void
  onStart: () => void
}

const HOUR_OPTIONS: WheelPickerOption<number>[] = Array.from({ length: 6 }, (_, i) => ({
  value: i,
  label: `${i}h`,
}))

const MINUTE_OPTIONS: WheelPickerOption<number>[] = Array.from({ length: 60 }, (_, i) => ({
  value: i,
  label: `${String(i).padStart(2, '0')}m`,
}))

function formatTargetPreview(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`
  }
  return `${String(m).padStart(2, '0')}:00`
}

export function StandbyView({
  phase,
  isOffline,
  titleInput,
  recentChips,
  studyMinutes,
  busy,
  onSelectPhase,
  onChangeStudyMinutes,
  onChangeTitle,
  onStart,
}: StandbyViewProps) {
  const [showWheel, setShowWheel] = useState(false)
  const isStudy = isOffline || phase === 'STUDY'

  const wheelHours = Math.floor(studyMinutes / 60)
  const wheelMins = studyMinutes % 60
  const isPreset = useMemo(
    () => (STUDY_PRESET_MINUTES as readonly number[]).includes(studyMinutes),
    [studyMinutes],
  )

  function handleWheelChange(nextHours: number, nextMins: number) {
    const total = nextHours * 60 + nextMins
    onChangeStudyMinutes(Math.max(1, total))
  }

  return (
    <div className="flex-1 p-3.5 flex flex-col justify-between gap-3 overflow-y-auto">
      <div className="space-y-3">
        <SegmentedControl<Phase>
          value={isOffline ? 'STUDY' : phase}
          onChange={onSelectPhase}
          options={[
            {
              value: 'STUDY',
              label: (
                <>
                  <Timer className="w-3.5 h-3.5" /> 学习
                </>
              ),
            },
            {
              value: 'GAME',
              disabled: isOffline,
              title: isOffline ? '离线模式仅支持学习' : undefined,
              label: (
                <>
                  <Gamepad2 className="w-3.5 h-3.5" /> 游戏
                </>
              ),
            },
          ]}
        />

        {isStudy ? (
          <div className="ot-card rounded-2xl p-3.5 space-y-3">
            <div className="text-center py-2">
              <div className="font-mono text-4xl font-light tracking-tight tabular-nums text-ink">
                {formatTargetPreview(studyMinutes)}
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1">
              {STUDY_PRESET_MINUTES.map((m) => {
                const active = studyMinutes === m && !showWheel
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      onChangeStudyMinutes(m)
                      setShowWheel(false)
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold font-mono transition-all ${
                      active ? 'ot-btn-outline shadow-xs' : 'ot-btn-secondary'
                    }`}
                  >
                    {m}m
                  </button>
                )
              })}
              <button
                type="button"
                onClick={() => setShowWheel((v) => !v)}
                className={`py-1.5 rounded-lg text-[11px] font-medium flex items-center justify-center transition-all ${
                  showWheel || !isPreset ? 'ot-btn-outline shadow-xs' : 'ot-btn-secondary'
                }`}
                title="自定义时长"
              >
                <SlidersHorizontal className="w-3 h-3" />
              </button>
            </div>

            <div className="ot-accordion" data-open={showWheel}>
              <div>
                <div className="pt-1">
                  <WheelPickerWrapper className="rounded-xl bg-subtle/70 border border-line px-2">
                    <WheelPicker
                      options={HOUR_OPTIONS}
                      value={wheelHours}
                      onValueChange={(h) => handleWheelChange(h, wheelMins)}
                      visibleCount={12}
                      optionItemHeight={30}
                      classNames={{
                        optionItem: 'text-xs font-mono text-ink-muted',
                        highlightWrapper: 'bg-brand-soft border-y border-brand-border rounded-l-lg',
                        highlightItem: 'text-xs font-mono font-semibold text-brand-text',
                      }}
                    />
                    <WheelPicker
                      options={MINUTE_OPTIONS}
                      value={wheelMins}
                      onValueChange={(m) => handleWheelChange(wheelHours, m)}
                      infinite
                      visibleCount={12}
                      optionItemHeight={30}
                      classNames={{
                        optionItem: 'text-xs font-mono text-ink-muted',
                        highlightWrapper: 'bg-brand-soft border-y border-brand-border rounded-r-lg',
                        highlightItem: 'text-xs font-mono font-semibold text-brand-text',
                      }}
                    />
                  </WheelPickerWrapper>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="ot-card rounded-2xl px-4 py-7 text-center">
            <div className="font-mono text-4xl font-light tracking-tight tabular-nums text-ink">00:00.00</div>
          </div>
        )}

        <div className="space-y-1.5">
          <input
            type="text"
            value={titleInput}
            onChange={(e) => onChangeTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onStart()}
            placeholder={isStudy ? '学习内容' : '游戏名称'}
            className="ot-input px-3 py-2 rounded-xl text-xs"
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
        开始
      </button>
    </div>
  )
}
