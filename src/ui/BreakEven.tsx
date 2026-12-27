'use client'
import { memo, useMemo, useRef, useState } from 'react'
import { ARCHS, FIELD, NAMES, show, spans, toPosition, toValue, usd, type Engine, type NumericKey, type Params } from '../engine'
import { useSize } from './hooks'

const KEYS: NumericKey[] = ['requests', 'corpus', 'answer', 'updates', 'errorCost', 'cheapAccuracy', 'recall', 'upkeep']
const STEPS = 140
export const BreakEven = memo(function BreakEven({ engine, params, onChange }: { engine: Engine; params: Params; onChange: (key: NumericKey, value: number) => void }) {
  const [chosen, choose] = useState<NumericKey>('requests'), [hover, setHover] = useState<number | null>(null)
  const keys = params.ownDocs === 1 ? KEYS.filter((k) => k !== 'updates') : KEYS
  const key = keys.includes(chosen) ? chosen : 'requests'
  const box = useRef<HTMLDivElement>(null), { width } = useSize(box)
  const field = FIELD[key], W = Math.max(280, width), H = W < 560 ? 300 : 360, left = 52, right = 12, top = 12, plotH = H - 62, plotW = W - left - right
  const data = useMemo(() => {
    const p = { ...params }
    return Array.from({ length: STEPS + 1 }, (_, i) => { p[key] = toValue(field, i / STEPS); return { value: p[key], all: engine.all(p) } })
  }, [engine, params, key, field])
  const ranges = useMemo(() => spans(engine, params, key), [engine, params, key])
  const costs = data.flatMap((d) => d.all.map((r) => r.total)).filter((v) => v > 0)
  const lo = Math.floor(Math.log10(Math.max(0.01, Math.min(...costs)))), hi = Math.max(lo + 1, Math.ceil(Math.log10(Math.max(...costs))))
  const X = (t: number) => left + t * plotW, Y = (v: number) => top + (1 - (Math.log10(Math.max(v, 10 ** lo)) - lo) / (hi - lo)) * plotH
  const ticks = field.scale === 'linear' ? [0, 0.25, 0.5, 0.75, 1].map((t) => toValue(field, t)) : (() => {
    const a = field.min === 0 ? (field.unit === 'usd' ? -2 : 0) : Math.ceil(Math.log10(field.min)), out: number[] = []
    for (let e = a; e <= Math.log10(field.max) + 1e-9; e++) out.push(10 ** e)
    const every = Math.ceil(out.length / (W < 560 ? 4 : 8)); return out.filter((_, i) => i % every === 0)
  })()
  const point = hover === null ? null : data[hover]
  const now = toPosition(field, params[key])
  const aim = (e: React.PointerEvent | React.MouseEvent) => { const r = box.current!.getBoundingClientRect(); return Math.min(STEPS, Math.max(0, Math.round(((e.clientX - r.left - left) / plotW) * STEPS))) }
  return (
    <section className="block" aria-labelledby="break-title">
      <div className="block-head">
        <h2 id="break-title">Where the lines cross</h2>
        <label className="pick">Vary <select value={key} onChange={(e) => { choose(e.target.value as NumericKey); setHover(null) }}>{keys.map((k) => <option key={k} value={k}>{FIELD[k].label.toLowerCase()}</option>)}</select></label>
      </div>
      <p className="lead">Total cost a month as one thing changes and the rest of your workload stays put. Both scales are logarithmic. Faint stretches break one of your limits.</p>
      <ul className="legend" aria-hidden="true">{ARCHS.map((a) => <li key={a}><i className={`key s-${a}`} />{NAMES[a]}</li>)}</ul>
      <div ref={box} className="chart" onPointerMove={(e) => setHover(aim(e))} onPointerDown={(e) => setHover(aim(e))} onPointerLeave={() => setHover(null)} onClick={(e) => onChange(key, data[aim(e)].value)}>
        <svg width={W} height={H} role="img" aria-label={`Cost a month against ${field.label.toLowerCase()}. ${ranges.map((s) => `${s.arch ? NAMES[s.arch] : 'Nothing fits'} from ${show(field, s.from)} to ${show(field, s.to)}`).join('. ')}.`}>
          {Array.from({ length: hi - lo + 1 }, (_, i) => 10 ** (lo + i)).filter((_, i, all) => i % Math.ceil(all.length / 7) === 0).map((v) => <g key={v}><line className="grid" x1={left} x2={W - right} y1={Y(v)} y2={Y(v)} /><text className="tick" x={left - 8} y={Y(v) + 4} textAnchor="end">{`$${v >= 1e9 ? v / 1e9 + 'B' : v >= 1e6 ? v / 1e6 + 'M' : v >= 1e3 ? v / 1e3 + 'K' : v}`}</text></g>)}
          {ticks.map((v) => <text key={v} className="tick" x={Math.min(W - right - 10, Math.max(left + 6, X(toPosition(field, v))))} y={top + plotH + 44} textAnchor="middle">{show(field, v)}</text>)}
          {ARCHS.map((a, k) => (
            <g key={a} className={`line s-${a}`}>
              {[true, false].map((ok) => <path key={String(ok)} className={ok ? '' : 'faint'} d={data.map((d, i) => {
                const fine = (j: number) => data[j].all[k].failures.length === 0
                // A segment belongs to the faint run if either end breaks a limit.
                const joined = i > 0 && (fine(i) && fine(i - 1)) === ok
                const seg = `${X(i / STEPS).toFixed(1)},${Y(d.all[k].total).toFixed(1)}`
                return joined ? `L${seg}` : `M${seg}`
              }).join('')} />)}
            </g>
          ))}
          {ranges.map((s, i) => { const a = X(toPosition(field, s.from)), b = X(i + 1 < ranges.length ? toPosition(field, ranges[i + 1].from) : 1); return <rect key={i} className={`span s-${s.arch ?? 'none'}`} x={a + 1} y={top + plotH + 12} width={Math.max(1, b - a - 2)} height={12} rx={2} /> })}
          {ranges.slice(1).map((s, i) => { const x = X(toPosition(field, s.from)); return <line key={i} className="cross" x1={x} x2={x} y1={top} y2={top + plotH + 24} /> })}
          <g className="now"><line x1={X(now)} x2={X(now)} y1={top} y2={top + plotH} /><circle cx={X(now)} cy={top + plotH + 18} r={7} /></g>
          {point && hover !== null && <g className="hover"><line x1={X(hover / STEPS)} x2={X(hover / STEPS)} y1={top} y2={top + plotH} />{ARCHS.map((a, k) => <circle key={a} className={`s-${a}`} cx={X(hover / STEPS)} cy={Y(point.all[k].total)} r={4} />)}</g>}
        </svg>
        {point && hover !== null && (
          <div className="tip" style={X(hover / STEPS) > W / 2 ? { right: W - X(hover / STEPS) + 12 } : { left: X(hover / STEPS) + 12 }}>
            <strong>{show(field, point.value)}</strong>
            {[...point.all].sort((a, b) => a.total - b.total).map((r) => <div key={r.arch} className={r.failures.length ? 'out' : ''}><i className={`key s-${r.arch}`} /><span>{NAMES[r.arch]}</span><b>{usd(r.total)}</b></div>)}
          </div>
        )}
      </div>
      <ol className="ranges">{ranges.map((s, i) => <li key={i}><i className={`key s-${s.arch ?? 'none'}`} /><b>{s.arch ? NAMES[s.arch] : 'Nothing fits your limits'}</b> {ranges.length === 1 ? 'over the whole range' : i === 0 ? `below ${show(field, s.to)}` : i === ranges.length - 1 ? `from ${show(field, s.from)} up` : `from ${show(field, s.from)} to ${show(field, s.to)}`}</li>)}</ol>
    </section>
  )
})
