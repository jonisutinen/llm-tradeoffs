'use client'
import { memo, useState } from 'react'
import { FIELD, show, toPosition, toValue, type NumericKey } from '../engine'
import { parseInput } from './parse'

export const Control = memo(function Control({ id, value, onChange, badge }: { id: NumericKey; value: number; onChange: (key: NumericKey, value: number) => void; badge?: string }) {
  const field = FIELD[id], [draft, setDraft] = useState<string | null>(null), [bad, setBad] = useState(false)
  const position = toPosition(field, value)
  const commit = () => {
    if (draft === null) return
    const parsed = parseInput(field, draft)
    if (parsed === null) { setBad(true); return }
    setBad(false); setDraft(null)
    if (parsed !== value) onChange(id, parsed)
  }
  return (
    <div className="control">
      <label className="control-name" htmlFor={`${id}-range`}>{field.label}{badge && <span className="badge">{badge}</span>}</label>
      <input
        className="control-value" type="text" inputMode="text" autoComplete="off" spellCheck={false}
        aria-label={`${field.label}, exact value`} aria-invalid={bad || undefined} aria-describedby={bad ? `${id}-bad` : undefined}
        value={draft ?? show(field, value)}
        onFocus={(e) => { setDraft(show(field, value)); const el = e.currentTarget; requestAnimationFrame(() => { if (document.activeElement === el) el.select() }) }}
        onChange={(e) => { setDraft(e.target.value); setBad(false) }}
        onBlur={() => { if (draft !== null && parseInput(field, draft) === null) { setDraft(null); setBad(false) } else commit() }}
        onKeyDown={(e) => { if (e.key === 'Enter') { commit() } if (e.key === 'Escape') { setDraft(null); setBad(false) } }}
      />
      <input
        id={`${id}-range`} type="range" min={0} max={1000} step={1} value={Math.round(position * 1000)}
        style={{ '--fill': `${position * 100}%` } as React.CSSProperties}
        aria-valuetext={show(field, value)} aria-describedby={`${id}-hint`}
        onChange={(e) => { setDraft(null); onChange(id, toValue(field, Number(e.target.value) / 1000)) }}
      />
      <p className="hint" id={`${id}-hint`}>{field.hint}</p>
      {bad && <p className="hint bad" id={`${id}-bad`} role="alert">Type a number, for example {field.unit === 'share' ? '90%' : field.unit === 'seconds' ? '30 s or 2 min' : field.unit === 'usd' ? '$0.50' : '20K or 1.5M'}.</p>}
    </div>
  )
})
