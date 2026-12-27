'use client'
import { useEffect, useMemo, useRef } from 'react'
import { ARCHS, FIELD, FIELDS, NAMES, chart, compact, toPosition, toValue, type Arch, type Engine, type Params, type Territory } from '../engine'
import { SERIES, mix } from './colors'
import { useLayout, useMedia, useSize } from './hooks'

export interface TrailPoint { x: number; y: number; who: number }
/** One row of borders per five pixels: finer than the eye follows, cheap enough to redraw every frame. */
const rowsFor = (height: number) => Math.min(90, Math.max(40, Math.round(height / 5)))
const X_TICKS = [1e3, 1e4, 1e5, 1e6], Y_TICKS = [1e3, 1e4, 1e5, 1e6]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Blend two scenarios on the sliders' own scales, so borders travel instead of jumping. */
function between(a: Params, b: Params, t: number): Params {
  if (t >= 1) return b
  const out = { ...b }
  for (const f of FIELDS) out[f.key] = toValue(f, lerp(toPosition(f, a[f.key]), toPosition(f, b[f.key]), t))
  return out
}
const whoAt = (row: Territory['rows'][number], x: number) => { let i = 0; while (i + 1 < row.count && row.x[i + 1] <= x) i++; return row.who[i] }

interface Label { x: number; y: number; show: boolean }
function placeLabels(map: Territory, W: number, H: number, widths: number[]): (Label | null)[] {
  const best: ({ score: number } & Label | null)[] = ARCHS.map(() => null), ROWS = map.rows.length, step = H / ROWS, reach = Math.ceil(12 / step)
  for (let r = 1; r < ROWS; r += 2) {
    const row = map.rows[r]
    for (let i = 0; i < row.count; i++) {
      const who = row.who[i]
      if (who < 0) continue
      let from = row.x[i], to = i + 1 < row.count ? row.x[i + 1] : 1
      // The name must fit between the borders over its whole height, not just along its middle.
      for (const n of [r - reach, r + reach]) {
        const near = map.rows[Math.min(ROWS - 1, Math.max(0, n))]
        for (let k = 0; k < near.count; k++) if (near.who[k] === who && near.x[k] < to && (k + 1 < near.count ? near.x[k + 1] : 1) > from) { from = Math.max(from, near.x[k]); to = Math.min(to, k + 1 < near.count ? near.x[k + 1] : 1); break }
      }
      const cx = (from + to) / 2
      let up = r, down = r
      while (up > 0 && whoAt(map.rows[up - 1], cx) === who) up--
      while (down < ROWS - 1 && whoAt(map.rows[down + 1], cx) === who) down++
      const w = (to - from) * W, h = Math.min(r - up, down - r) * 2 * step + step
      const score = Math.min(w, h * 3)
      if (!best[who] || score > best[who]!.score) best[who] = { score, x: cx * W, y: (r + 0.5) * step, show: w > widths[who] + 8 && h > 24 }
    }
  }
  return best
}

export function TerritoryMap({ engine, params, winner, morphKey, trail, trailTo, summary, onMove }: {
  engine: Engine; params: Params; winner: number; morphKey: number; trail: TrailPoint[] | null; trailTo: number; summary: string
  onMove: (requests: number, corpus: number) => void
}) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const { width: W, height: H } = useSize(box)
  const dark = useMedia('(prefers-color-scheme: dark)'), still = useMedia('(prefers-reduced-motion: reduce)')
  const drawn = useRef<{ params: Params; labels: (Label | null)[] } | null>(null)
  const seen = useRef(-1)
  // The borders do not depend on where the marker is, only on everything else.
  const rest = useMemo(() => params, FIELDS.filter((f) => f.key !== 'requests' && f.key !== 'corpus').map((f) => params[f.key] as number | string).concat(params.main, params.cheap, params.ownDocs)) // eslint-disable-line
  const px = toPosition(FIELD.requests, params.requests) * W, py = (1 - toPosition(FIELD.corpus, params.corpus)) * H
  const paint = useRef<(map: Territory) => void>(() => {})
  const last = useRef<Territory | null>(null)

  paint.current = (map) => {
    const el = canvas.current
    if (!el || !W || !H) return
    const ratio = Math.min(3, window.devicePixelRatio || 1)
    if (el.width !== Math.round(W * ratio) || el.height !== Math.round(H * ratio)) { el.width = Math.round(W * ratio); el.height = Math.round(H * ratio) }
    const c = el.getContext('2d')!
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    const series = SERIES[dark ? 'dark' : 'light'], ground = dark ? '#16243a' : '#ffffff', ink = dark ? '#eaf0f7' : '#14213a'
    const none = dark ? '#22314a' : '#dfe5ea'
    const fill = ARCHS.map((a, i) => mix(series[a], ground, i === winner ? (dark ? 0.72 : 0.52) : dark ? 0.4 : 0.3))
    const color = (who: number) => (who < 0 ? none : fill[who])
    const ROWS = map.rows.length, step = H / ROWS
    // Bands start and end on whole device pixels, otherwise the areas below shine through the joints.
    const snap = (y: number) => Math.round(y * ratio) / ratio
    const edges = new Path2D()
    const band = (row: Territory['rows'][number], next: Territory['rows'][number], y0: number, y1: number) => {
      for (let i = 0; i < row.count; i++) {
        const a = row.x[i] * W, b = next.x[i] * W, top = snap(y0), end = snap(y1)
        c.fillStyle = color(row.who[i])
        c.beginPath(); c.moveTo(a, top); c.lineTo(W, top); c.lineTo(W, end); c.lineTo(b, end); c.closePath(); c.fill()
        if (i > 0) { edges.moveTo(a, y0); edges.lineTo(b, y1) }
      }
    }
    band(map.rows[0], map.rows[0], 0, step / 2)
    for (let r = 0; r < ROWS - 1; r++) {
      const row = map.rows[r], next = map.rows[r + 1], y0 = (r + 0.5) * step, y1 = y0 + step
      let same = row.count === next.count
      for (let i = 0; same && i < row.count; i++) same = row.who[i] === next.who[i]
      if (same) { band(row, next, y0, y1); continue }
      const mid = y0 + step / 2
      band(row, row, y0, mid); band(next, next, mid, y1)
      const cuts = [...row.x.slice(0, row.count), ...next.x.slice(0, next.count), 1].sort((a, b) => a - b)
      for (let i = 0; i + 1 < cuts.length; i++) {
        const m = (cuts[i] + cuts[i + 1]) / 2
        if (whoAt(row, m) !== whoAt(next, m)) { edges.moveTo(cuts[i] * W, mid); edges.lineTo(cuts[i + 1] * W, mid) }
      }
    }
    band(map.rows[ROWS - 1], map.rows[ROWS - 1], H - step / 2, H)
    c.strokeStyle = ink; c.globalAlpha = dark ? 0.14 : 0.1; c.lineWidth = 1
    c.beginPath()
    for (const v of X_TICKS) { const x = Math.round(toPosition(FIELD.requests, v) * W) + 0.5; c.moveTo(x, 0); c.lineTo(x, H) }
    for (const v of Y_TICKS) { const y = Math.round((1 - toPosition(FIELD.corpus, v)) * H) + 0.5; c.moveTo(0, y); c.lineTo(W, y) }
    c.stroke()
    c.globalAlpha = 1; c.lineWidth = 1.6; c.lineJoin = 'round'; c.stroke(edges)

    const size = W < 480 ? 14 : 17
    c.font = `650 ${size}px "Archivo Variable", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'
    const want = placeLabels(map, W, H, ARCHS.map((a) => c.measureText(NAMES[a]).width)), had = drawn.current?.labels
    const labels = want.map((l, i) => {
      if (!l) return null
      const old = had?.[i], far = old ? Math.hypot(old.x - l.x, old.y - l.y) : 0
      const now = old?.show && l.show && far > 1 && !still ? { x: lerp(old.x, l.x, 0.35), y: lerp(old.y, l.y, 0.35), show: true } : l
      if (now.show) { c.fillStyle = ink; c.fillText(NAMES[ARCHS[i]], now.x, now.y) }
      return now
    })
    drawn.current = { params: rest, labels }

    if (trail && trail.length > 1) {
      const count = Math.max(1, Math.round(trailTo * (trail.length - 1)))
      c.beginPath(); trail.slice(0, count + 1).forEach((p, i) => (i ? c.lineTo(p.x * W, p.y * H) : c.moveTo(p.x * W, p.y * H)))
      c.strokeStyle = ground; c.lineWidth = 6; c.lineCap = 'round'; c.stroke(); c.strokeStyle = ink; c.lineWidth = 2.5; c.stroke()
      for (let i = 1; i <= count; i++) if (trail[i].who !== trail[i - 1].who) {
        c.beginPath(); c.arc(trail[i].x * W, trail[i].y * H, 6, 0, 7); c.fillStyle = ground; c.fill(); c.lineWidth = 2.5; c.strokeStyle = ink; c.stroke()
      }
    }
  }

  // Borders: follow a slider directly, glide on a scenario change or on first sight.
  useEffect(() => {
    if (!W || !H) return
    const first = seen.current === -1, jump = seen.current !== morphKey
    const from: Params | null = first ? { ...rest, upkeep: 5000, maxWait: Math.max(1, rest.maxWait / 6) } : drawn.current?.params ?? null
    seen.current = morphKey
    const draw = (p: Params) => { const map = chart(engine, p, rowsFor(H)); last.current = map; paint.current(map) }
    if (!jump || still || !from) { draw(rest); return }
    const length = first ? 1500 : 650
    let frame = 0, start = 0
    const tick = (now: number) => {
      start ||= now
      const t = Math.min(1, (now - start) / length), ease = 1 - Math.pow(1 - t, 3)
      draw(between(from, rest, ease))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(frame); }
  }, [engine, rest, morphKey, W, H, still])
  useLayout(() => { if (last.current) paint.current(last.current) }, [winner, trail, trailTo, dark, W, H])
  // Labels ease towards their place; let them arrive once the borders stop.
  useEffect(() => {
    if (still) return
    let n = 0, frame = requestAnimationFrame(function settle() { if (last.current) paint.current(last.current); if (++n < 14) frame = requestAnimationFrame(settle) })
    return () => cancelAnimationFrame(frame)
  }, [rest, winner, still])
  useEffect(() => { document.fonts?.ready.then(() => last.current && paint.current(last.current)) }, [])

  const move = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect()
    onMove(toValue(FIELD.requests, (clientX - r.left) / r.width), toValue(FIELD.corpus, 1 - (clientY - r.top) / r.height))
  }
  const nudge = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.01, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key]
    if (!d) return
    e.preventDefault()
    const nudged = (key: 'requests' | 'corpus', by: number) => (by ? toValue(FIELD[key], toPosition(FIELD[key], params[key]) + by) : params[key])
    onMove(nudged('requests', d[0]), nudged('corpus', d[1]))
  }
  const arch: Arch | null = winner < 0 ? null : ARCHS[winner]
  return (
    <figure className="map">
      <p className="map-top" aria-hidden="true"><span>Document size, tokens</span><strong>{summary}</strong></p>
      <div className="map-y" aria-hidden="true">{Y_TICKS.map((v) => <span key={v} className="tick" style={{ top: `${(1 - toPosition(FIELD.corpus, v)) * 100}%` }}>{compact(v)}</span>)}</div>
      <div className="map-box" ref={box}
        onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); move(e.clientX, e.clientY) } }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e.clientX, e.clientY) }}
        onClick={(e) => { if ((e.nativeEvent as PointerEvent).pointerType !== 'mouse' && e.target === canvas.current) move(e.clientX, e.clientY) }}>
        <canvas ref={canvas} role="img" aria-label={`Map of the cheapest architecture by requests a month and document size. Your workload is in ${arch ? NAMES[arch] : 'an area where nothing meets the requirements'}.`} />
        {W > 0 && (
          <button type="button" className="marker" style={{ transform: `translate(${px}px, ${py}px)` }} data-arch={arch ?? 'none'}
            aria-label={`Your workload: ${compact(params.requests)} requests a month, ${compact(params.corpus)} tokens. Use the arrow keys to move it.`}
            onKeyDown={nudge}
            onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) { e.stopPropagation(); move(e.clientX, e.clientY) } }}>
            <span className="marker-dot" /><span className="marker-ring" key={arch} />
          </button>
        )}
      </div>
      <div className="map-x" aria-hidden="true">{X_TICKS.map((v) => <span key={v} className="tick" style={{ left: `${toPosition(FIELD.requests, v) * 100}%` }}>{compact(v)}</span>)}<span className="axis-name">Requests a month</span></div>
    </figure>
  )
}
