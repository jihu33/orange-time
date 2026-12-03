import type { ReactNode } from 'react'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  disabled?: boolean
  title?: string
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  size?: 'md' | 'sm'
  className?: string
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className = '',
}: SegmentedControlProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )
  const isSmall = size === 'sm'

  return (
    <div
      className={`ot-segment-track grid p-0.5 ${isSmall ? 'rounded-lg' : 'rounded-xl'} ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      role="tablist"
    >
      <div
        aria-hidden="true"
        className={`ot-segment-indicator ${isSmall ? '!rounded-md' : '!rounded-[10px]'}`}
        style={{
          width: `calc((100% - 4px) / ${options.length})`,
          transform: `translateX(${activeIndex * 100}%)`,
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
            disabled={opt.disabled}
            title={opt.title}
            onClick={() => !opt.disabled && onChange(opt.value)}
            className={`ot-segment-tab flex items-center justify-center gap-1.5 ${
              isSmall ? 'px-2.5 py-1 text-[11px] font-medium rounded-md' : 'py-2 text-xs font-semibold rounded-[10px]'
            } ${
              active
                ? '!text-brand-text'
                : opt.disabled
                  ? '!text-ink-muted cursor-not-allowed'
                  : ''
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
