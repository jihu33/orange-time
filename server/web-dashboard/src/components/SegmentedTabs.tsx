import type { ReactNode } from 'react'

export interface SegmentedTabOption<T extends string> {
  value: T
  label: ReactNode
}

interface SegmentedTabsProps<T extends string> {
  options: SegmentedTabOption<T>[]
  value: T
  onChange: (next: T) => void
  size?: 'sm' | 'md'
  className?: string
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  size = 'sm',
  className = '',
}: SegmentedTabsProps<T>) {
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )
  const isSm = size === 'sm'

  return (
    <div
      className={`ot-segment-track inline-grid p-0.5 ${isSm ? 'rounded-xl' : 'rounded-2xl'} ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      role="tablist"
    >
      <div
        aria-hidden="true"
        className={`ot-segment-indicator ${isSm ? '!rounded-[9px]' : '!rounded-xl'}`}
        style={{
          width: `calc((100% - 4px) / ${options.length})`,
          transform: `translateX(${activeIdx * 100}%)`,
        }}
      />
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`ot-segment-tab flex items-center justify-center gap-1.5 whitespace-nowrap ${
              isSm ? 'px-3 py-1.5 text-xs font-semibold rounded-[9px]' : 'px-4 py-2 text-xs font-semibold rounded-xl'
            } ${active ? '!text-brand-text' : ''}`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
