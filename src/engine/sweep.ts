import { ARCHS, type Arch, type Engine } from './model'
import { FIELD, FIELDS, toPosition, toValue, type NumericKey, type Params } from './params'

export interface Tip { key: NumericKey; at: number; direction: 'above' | 'below'; from: Arch | null; to: Arch | null }
export interface Span { from: number; to: number; arch: Arch | null }
const name = (i: number): Arch | null => (i < 0 ? null : ARCHS[i])

/** Narrow a change between two slider positions to the first position on the far side. */
function bisect(test: (t: number) => number, a: number, b: number, side: number): number {
  let lo = a, hi = b
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (mid === lo || mid === hi) break
    if (test(mid) === side) lo = mid; else hi = mid
  }
  return hi
}

function along(engine: Engine, params: Params, key: NumericKey) {
  const p = { ...params }, field = FIELD[key]
  return (t: number) => { p[key] = toValue(field, t); return engine.winner(p) }
}

/** The nearest value of `key`, in each direction, at which a different architecture wins. */
export function tipsFor(engine: Engine, params: Params, key: NumericKey, samples = 80): Tip[] {
  const field = FIELD[key], at = along(engine, params, key), start = toPosition(field, params[key]), here = engine.winner(params)
  const tips: Tip[] = []
  for (const sign of [1, -1]) {
    let previous = start
    for (let i = 1; i <= samples; i++) {
      const t = start + (sign * i) / samples
      const x = Math.min(1, Math.max(0, t))
      if (at(x) !== here) {
        const edge = bisect(at, previous, x, here), value = toValue(field, edge)
        if (value !== params[key]) tips.push({ key, at: value, direction: sign > 0 ? 'above' : 'below', from: name(here), to: name(at(edge)) })
        break
      }
      if (x === 0 || x === 1) break
      previous = x
    }
  }
  return tips
}

const TIP_KEYS = FIELDS.map((f) => f.key).filter((k) => k !== 'falseAlarm' && k !== 'changedShare')
/** What would change the answer, closest first (distance measured on the slider's own scale). */
export function tippingPoints(engine: Engine, params: Params): Tip[] {
  const skip = params.ownDocs === 1 ? new Set<NumericKey>(['sets', 'updates']) : new Set<NumericKey>()
  const distance = (tip: Tip) => Math.abs(toPosition(FIELD[tip.key], tip.at) - toPosition(FIELD[tip.key], params[tip.key]))
  return TIP_KEYS.filter((k) => !skip.has(k)).flatMap((k) => tipsFor(engine, params, k)).sort((a, b) => distance(a) - distance(b))
}

/** Which architecture wins over the whole range of `key`. */
export function spans(engine: Engine, params: Params, key: NumericKey, samples = 160): Span[] {
  const field = FIELD[key], at = along(engine, params, key)
  const out: Span[] = []
  let from = 0, current = at(0), checked = 0
  for (let i = 1; i <= samples; i++) {
    const t = i / samples
    // A step can hide more than one change, so keep splitting until the far end agrees.
    while (at(t) !== current) {
      const edge = bisect(at, checked, t, current)
      out.push({ from: toValue(field, from), to: toValue(field, edge), arch: name(current) })
      from = checked = edge
      current = at(edge)
    }
    checked = t
  }
  out.push({ from: toValue(field, from), to: field.max, arch: name(current) })
  return out
}

/** Value of `key` where two architectures cost the same, ignoring requirements. */
export function crossings(engine: Engine, params: Params, key: NumericKey, a: Arch, b: Arch, samples = 160): number[] {
  const p = { ...params }, field = FIELD[key]
  const sign = (t: number) => { p[key] = toValue(field, t); return engine.evaluate(a, p).total < engine.evaluate(b, p).total ? 0 : 1 }
  const out: number[] = []
  let previous = sign(0)
  for (let i = 1; i <= samples; i++) {
    const s = sign(i / samples)
    if (s !== previous) out.push(toValue(field, bisect(sign, (i - 1) / samples, i / samples, previous)))
    previous = s
  }
  return out
}

/** One horizontal stretch of the map: row, start and end position (0..1), winner index. */
export interface Territory { rows: { x: Float32Array; who: Int8Array; count: number }[] }

/** Winner for every point of the requests x document-size plane, with exact borders along each row. */
export function chart(engine: Engine, params: Params, rowCount: number, samples = 26): Territory {
  const p = { ...params }, fx = FIELD.requests, fy = FIELD.corpus
  const lx = Math.log(fx.max / fx.min), ly = Math.log(fy.max / fy.min)
  const at = (t: number) => { p.requests = fx.min * Math.exp(lx * t); return engine.winner(p) }
  const rows: Territory['rows'] = []
  for (let r = 0; r < rowCount; r++) {
    p.corpus = fy.min * Math.exp(ly * (1 - (r + 0.5) / rowCount))
    const x = new Float32Array(12), who = new Int8Array(12)
    let count = 0, current = at(0)
    who[0] = current
    for (let i = 1; i <= samples; i++) {
      const w = at(i / samples)
      if (w === current) continue
      let lo = (i - 1) / samples, hi = i / samples
      for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2; if (at(mid) === current) lo = mid; else hi = mid }
      if (count < 11) { count++; x[count] = hi; who[count] = w }
      current = w
    }
    rows.push({ x, who, count: count + 1 })
  }
  return { rows }
}
