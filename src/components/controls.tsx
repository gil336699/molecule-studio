// Small controls in the site's style: square ink buttons, segmented buttons that fill with ink when pressed,
// ruled sliders with a red mono value, and square check boxes.
import { useId, type ReactNode } from 'react'

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="section">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

export function Slider({
  label,
  tip,
  value,
  min,
  max,
  step,
  format,
  disabled,
  onChange,
}: {
  label: ReactNode
  tip: string
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  disabled?: boolean
  onChange: (v: number) => void
}) {
  const id = useId()
  const fill = `${(((value - min) / (max - min)) * 100).toFixed(1)}%`
  return (
    <div className="row" data-tip={tip}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--fill': fill } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="value">{format(value)}</span>
    </div>
  )
}

export function Check({ label, tip, checked, disabled, onChange }: { label: ReactNode; tip: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check" data-tip={tip}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

export interface SegOption<T extends string> {
  value: T
  label: ReactNode
  tip: string
  keyHint?: string
  disabled?: boolean
  disabledTip?: string
}

export function Seg<T extends string>({ label, options, value, onChange, full }: { label: string; options: SegOption<T>[]; value: T | null; onChange: (v: T) => void; full?: boolean }) {
  return (
    <div className={`seg${full ? ' full' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className="btn"
          aria-pressed={value === o.value}
          aria-disabled={o.disabled || undefined}
          data-tip={o.disabled ? (o.disabledTip ?? o.tip) : o.tip}
          data-key={o.keyHint}
          onClick={() => !o.disabled && onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Button({
  children,
  tip,
  keyHint,
  primary,
  small,
  disabled,
  disabledTip,
  onClick,
  label,
}: {
  children: ReactNode
  tip: string
  keyHint?: string
  primary?: boolean
  small?: boolean
  disabled?: boolean
  disabledTip?: string
  onClick: () => void
  label?: string
}) {
  return (
    <button
      type="button"
      className={`btn${primary ? ' primary' : ''}${small ? ' small' : ''}`}
      aria-disabled={disabled || undefined}
      aria-label={label}
      data-tip={disabled ? (disabledTip ?? tip) : tip}
      data-key={keyHint}
      onClick={() => !disabled && onClick()}
    >
      {children}
    </button>
  )
}
