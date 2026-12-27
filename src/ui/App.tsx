'use client'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import {
  ARCHS, DEFAULT, Engine, FIELD, FIELDS, HOW, NAMES, RISKS, SCENARIOS, adr, advise, catalogOn, compact, decode, duration, encode, failureText,
  percent, priceAgeDays, show, tipText, toPosition, toValue, usd, withModel, type Arch, type Field, type NumericKey, type Params, type Result,
} from '../engine'
import { BreakEven } from './BreakEven'
import { Control } from './Control'
import { TerritoryMap, type TrailPoint } from './TerritoryMap'
import { Worked, type Focus } from './Worked'
import { useMedia } from './hooks'

const LOAD: NumericKey[] = ['requests', 'corpus', 'answer', 'updates'], LIMITS: NumericKey[] = ['maxWait', 'minAccuracy', 'errorCost'], MORE: NumericKey[] = ['sets', 'instructions', 'question']
const GROUPS: { id: Field['group']; name: string }[] = [
  { id: 'quality', name: 'Model quality' }, { id: 'retrieval', name: 'Retrieval' }, { id: 'agent', name: 'Agent loop' }, { id: 'traffic', name: 'Traffic and upkeep' }, { id: 'speed', name: 'Speed' },
]
const GROWTH_MS = 8000
const waitText = (r: Result) => (r.arch === 'batch' ? 'up to 24 h' : duration(r.wait))
const at = (i: number): Arch | null => (i < 0 ? null : ARCHS[i])

/** Ten to a hundred times more traffic while the documents grow too: which design survives, and until when? */
function growthPath(engine: Engine, params: Params): (TrailPoint & { requests: number; corpus: number })[] {
  const x0 = toPosition(FIELD.requests, Math.max(100, params.requests / 60)), x1 = toPosition(FIELD.requests, Math.min(10_000_000, params.requests * 60))
  const y0 = toPosition(FIELD.corpus, Math.max(200, params.corpus / 5)), y1 = toPosition(FIELD.corpus, Math.min(10_000_000, params.corpus * 8))
  const p = { ...params }
  return Array.from({ length: 361 }, (_, i) => {
    const t = i / 360, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t * t
    p.requests = toValue(FIELD.requests, x); p.corpus = toValue(FIELD.corpus, y)
    return { x, y: 1 - y, requests: p.requests, corpus: p.corpus, who: engine.winner(p) }
  })
}

export function App({ buildDate }: { buildDate: string }) {
  const [today, setToday] = useState(buildDate)
  const catalog = useMemo(() => catalogOn(today), [today])
  const engine = useMemo(() => new Engine(catalog), [catalog])
  const [params, setParams] = useState<Params>(DEFAULT.params), [scenario, setScenario] = useState<string | null>(DEFAULT.id)
  const [morph, setMorph] = useState(0), [open, setOpen] = useState<{ arch: Arch; focus: Focus } | null>(null)
  const [notice, setNotice] = useState<string | null>(null), [copied, setCopied] = useState<'link' | 'record' | 'failed' | null>(null)
  const [growth, setGrowth] = useState<{ path: ReturnType<typeof growthPath>; home: Params; playing: boolean } | null>(null), [progress, setProgress] = useState(1)
  const [flip, setFlip] = useState<string | null>(null)
  const still = useMedia('(prefers-reduced-motion: reduce)')
  const ready = useRef(false), previous = useRef<number | null>(null)

  const winner = engine.winner(params), pick = at(winner)
  const slow = useDeferredValue(params)
  const now = useMemo(() => advise(engine, params, false), [engine, params])
  const tips = useMemo(() => advise(engine, slow).tips, [engine, slow])
  const age = priceAgeDays(catalog.checkedOn, today), stale = age > catalog.staleAfterDays

  const load = useCallback((text: string) => {
    const shared = decode(text, catalogOn(new Date().toISOString().slice(0, 10)))
    if (!shared) return
    setParams(shared.params); setMorph((m) => m + 1); setGrowth(null)
    setScenario(SCENARIOS.find((s) => (Object.keys(s.params) as (keyof Params)[]).every((k) => s.params[k] === shared.params[k]))?.id ?? null)
    const current = catalogOn(buildDate).checkedOn, notes: string[] = []
    if (shared.pricedOn && shared.pricedOn !== current) notes.push(`This link was made with prices from ${shared.pricedOn}. The costs shown here use prices from ${current}.`)
    if (shared.ignored.length) notes.push(`Part of the link could not be read (${shared.ignored.join(', ')}), so those values are defaults.`)
    setNotice(notes.join(' ') || null)
  }, [buildDate])
  useEffect(() => {
    setToday(new Date().toISOString().slice(0, 10))
    if (location.hash) load(location.hash)
    ready.current = true
    const change = () => load(location.hash)
    addEventListener('hashchange', change)
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {})
    return () => removeEventListener('hashchange', change)
  }, [load])
  // Settings live after the #, which browsers never send to a server.
  useEffect(() => {
    if (!ready.current || growth?.playing || (scenario === DEFAULT.id && !location.hash)) return
    const timer = setTimeout(() => history.replaceState(null, '', '#' + encode(params, catalog.checkedOn)), 250)
    return () => clearTimeout(timer)
  }, [params, catalog, growth, scenario])
  useEffect(() => {
    if (previous.current !== null && previous.current !== winner) {
      const was = at(previous.current)
      setFlip(pick ? (was ? `${NAMES[pick]} just took over from ${NAMES[was]}.` : `${NAMES[pick]} now meets your limits.`) : 'Nothing meets your limits any more.')
    }
    previous.current = winner
  }, [winner, pick])

  const change = useCallback((key: NumericKey, value: number) => { setGrowth(null); setScenario(null); setParams((p) => (p[key] === value ? p : { ...p, [key]: value })) }, [])
  const move = useCallback((requests: number, corpus: number) => { setGrowth(null); setScenario(null); setParams((p) => ({ ...p, requests, corpus })) }, [])
  const choose = (id: string) => { const s = SCENARIOS.find((x) => x.id === id)!; setGrowth(null); setNotice(null); previous.current = null; setFlip(null); setParams(s.params); setScenario(id); setMorph((m) => m + 1) }

  const play = () => {
    const path = growthPath(engine, growth?.home ?? params)
    setGrowth({ path, home: growth?.home ?? params, playing: !still }); setProgress(still ? 1 : 0)
    if (still) setParams((p) => ({ ...p, requests: path[360].requests, corpus: path[360].corpus }))
  }
  const playing = growth?.playing ? growth.path : null
  useEffect(() => {
    if (!playing) return
    let frame = 0, start = 0
    const tick = (time: number) => {
      start ||= time
      const t = Math.min(1, (time - start) / GROWTH_MS), p = playing[Math.round(t * 360)]
      setProgress(t); setParams((q) => ({ ...q, requests: p.requests, corpus: p.corpus }))
      if (t < 1) frame = requestAnimationFrame(tick)
      else setGrowth((g) => g && { ...g, playing: false })
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])
  const chapters = useMemo(() => {
    if (!growth) return null
    const out: { arch: Arch | null; from: number }[] = []
    growth.path.forEach((p, i) => { if (i === 0 || p.who !== growth.path[i - 1].who) out.push({ arch: at(p.who), from: p.requests }) })
    return out
  }, [growth])

  const link = () => `${location.origin}${location.pathname}#${encode(params, catalog.checkedOn)}`
  const [record, setRecord] = useState('')
  const deferredRecord = useDeferredValue(params)
  useEffect(() => { if (!growth?.playing) setRecord(adr(engine, deferredRecord, catalog, today, `${location.origin}${location.pathname}#${encode(deferredRecord, catalog.checkedOn)}`)) }, [engine, deferredRecord, catalog, today, growth])
  const copy = async (what: 'link' | 'record') => {
    try { await navigator.clipboard.writeText(what === 'link' ? link() : record); setCopied(what) } catch { setCopied('failed') }
    setTimeout(() => setCopied(null), 2500)
  }
  const download = () => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([record], { type: 'text/markdown' }))
    a.href = url; a.download = `adr-${today}-llm-architecture.md`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const best = now.pick, top = Math.max(...now.ranked.map((r) => r.total)), about = SCENARIOS.find((s) => s.id === scenario)
  const hidden = params.ownDocs === 1 ? new Set<NumericKey>(['updates', 'sets']) : new Set<NumericKey>()
  const controls = (keys: NumericKey[]) => keys.filter((k) => !hidden.has(k)).map((k) => <Control key={k} id={k} value={params[k]} onChange={change} />)

  return (
    <>
      <a className="skip" href="#workload">Skip to the workload</a>
      <header className="top">
        <h1>Where one LLM architecture beats another</h1>
        <div className="top-tools">
          <label className="pick">Start from <select value={scenario ?? ''} onChange={(e) => choose(e.target.value)}>{scenario === null && <option value="" disabled>your own workload</option>}{SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.name.toLowerCase()}</option>)}</select></label>
          <button type="button" className="button" onClick={() => copy('link')}>{copied === 'link' ? 'Link copied' : 'Copy link'}</button>
        </div>
      </header>
      {(notice || stale) && <p className="notice" role="status">{stale && `Prices were last checked ${age} days ago and may have changed. `}{notice}</p>}

      <main>
        <div className="cockpit">
          <section className={`verdict s-${pick ?? 'none'}`} aria-label="Recommendation">
            <p className="verdict-lead">{best ? 'Cheapest that meets your limits' : 'No option meets your limits'}</p>
            <h2 key={pick ?? 'none'}>{pick ? NAMES[pick] : 'Nothing fits'}</h2>
            {best && (
              <div className="figures">
                <button type="button" onClick={() => setOpen({ arch: best.arch, focus: 'cost' })}><strong>{usd(best.total)}</strong><span>a month</span></button>
                <button type="button" onClick={() => setOpen({ arch: best.arch, focus: 'wait' })}><strong>{waitText(best)}</strong><span>{best.arch === 'batch' ? 'wait' : 'wait, estimate'}</span></button>
                <button type="button" onClick={() => setOpen({ arch: best.arch, focus: 'accuracy' })}><strong>{percent(best.accuracy)}</strong><span>right, assumed</span></button>
              </div>
            )}
            <div className="why">
              {pick && <p>{HOW[pick]}</p>}
              {best ? <p>{now.reasons[0]}</p> : <ul>{now.reasons.slice(1).map((r) => <li key={r}>{r}</li>)}</ul>}
              {tips.length > 0 && <><h3>What would change this</h3><ul className="tips">{tips.slice(0, 3).map((t) => <li key={t.key + t.direction}><button type="button" onClick={() => change(t.key, t.at)}>{tipText(t)}</button></li>)}</ul></>}
            </div>
            <p className="flip" aria-live={growth?.playing ? 'off' : 'polite'}>{flip}</p>
          </section>

          <div className="map-side">
            <TerritoryMap engine={engine} params={params} winner={winner} morphKey={morph} trail={growth?.path ?? null} trailTo={progress} summary={best ? `${NAMES[best.arch]}, ${usd(best.total)}` : 'Nothing fits'} onMove={move} />
            <div className="map-tools">
              <button type="button" className="button solid" onClick={growth?.playing ? () => setGrowth({ ...growth, playing: false }) : play}>{growth?.playing ? 'Stop' : growth ? 'Play growth again' : 'Play growth'}</button>
              {growth && !growth.playing && <button type="button" className="button" onClick={() => { setParams(growth.home); setGrowth(null) }}>Back to my workload</button>}
              {!growth && <p className="hint">Each area is where that design is cheapest. Drag the dot, move a slider, or watch what happens as traffic and documents grow.</p>}
              {growth && !growth.playing && chapters && <p className="hint">{chapters.length === 1 ? `${chapters[0].arch ? NAMES[chapters[0].arch] : 'Nothing'} holds all the way.` : chapters.map((c, i) => { const who = c.arch ? NAMES[c.arch] : 'nothing'; return i === 0 ? `You start with ${who}.` : `At ${compact(c.from)} requests a month ${who} ${c.arch ? 'takes over' : 'fits any more'}.` }).join(' ')}</p>}
              {growth?.playing && <p className="hint">{compact(params.requests)} requests a month, {compact(params.corpus)}-token documents</p>}
            </div>
          </div>

          <section className="workload" id="workload" aria-labelledby="load-title">
            <h2 id="load-title">Your workload</h2>
            <fieldset className="seg"><legend>Documents</legend><div>
              {([[0, 'Shared by requests'], [1, 'New with every request']] as const).map(([v, name]) => <label key={v}><input type="radio" name="own" checked={params.ownDocs === v} onChange={() => { setGrowth(null); setScenario(null); setMorph((m) => m + 1); setParams((p) => ({ ...p, ownDocs: v })) }} /><span>{name}</span></label>)}</div>
            </fieldset>
            {controls(LOAD)}
            <h3>Limits</h3>
            {controls(LIMITS)}
            <details><summary>Instructions, questions{params.ownDocs === 0 && ', document sets'}</summary>{controls(MORE)}</details>
          </section>
        </div>

        {about && <section className="block about" aria-label="About this example"><p className="lead">{about.summary}</p><ul>{about.facts.map((f) => <li key={f}>{f}</li>)}</ul></section>}

        <section className="block" aria-labelledby="compare-title">
          <h2 id="compare-title">All six, side by side</h2>
          <p className="lead">Press any number to see how it was calculated.</p>
          <ul className="legend"><li><i className="key part-tokens" />Tokens</li><li><i className="key part-upkeep" />Upkeep</li><li><i className="key part-errors" />Fixing wrong answers</li></ul>
          <div className="compare" role="table" aria-label="Architectures compared">
            <div role="row" className="row head"><span role="columnheader">Design</span><span role="columnheader">Cost a month</span><span role="columnheader">Wait</span><span role="columnheader">Accuracy</span><span role="columnheader">Main risk</span></div>
            {now.ranked.map((r) => (
              <div role="row" key={r.arch} className={`row ${r.failures.length ? 'out' : ''} ${r === best ? 'best' : ''}`}>
                <div role="rowheader" className="name"><i className={`key s-${r.arch}`} /><div><strong>{NAMES[r.arch]}</strong>{r.failures.length > 0 ? <span className="fail">{failureText(r, params)}</span> : <span className="ok">{r === best ? 'Cheapest within limits' : 'Within limits'}</span>}</div></div>
                <div role="cell" className="cost"><button type="button" className="number" onClick={() => setOpen({ arch: r.arch, focus: 'cost' })} aria-label={`${NAMES[r.arch]}, ${usd(r.total)} a month. Show the calculation.`}>{usd(r.total)}</button>
                  <div className="bar" aria-hidden="true">{([['tokens', r.tokensUsd], ['upkeep', r.upkeepUsd], ['errors', r.errorsUsd]] as const).filter(([, v]) => v > 0).map(([k, v]) => <i key={k} className={`part-${k}`} style={{ width: `${(v / top) * 100}%` }} />)}</div></div>
                <div role="cell" className="num"><span className="cell-name">Wait</span><button type="button" className="number" onClick={() => setOpen({ arch: r.arch, focus: 'wait' })} aria-label={`${NAMES[r.arch]}, wait ${waitText(r)}. Show the calculation.`}>{waitText(r)}</button></div>
                <div role="cell" className="num"><span className="cell-name">Accuracy</span><button type="button" className="number" onClick={() => setOpen({ arch: r.arch, focus: 'accuracy' })} aria-label={`${NAMES[r.arch]}, accuracy ${percent(r.accuracy)}. Show the calculation.`}>{percent(r.accuracy)}</button></div>
                <p role="cell" className="risk">{RISKS[r.arch]}</p>
              </div>
            ))}
          </div>
        </section>

        <BreakEven engine={engine} params={slow} onChange={change} />

        <section className="block" aria-labelledby="assume-title">
          <h2 id="assume-title">Assumptions</h2>
          <p className="lead">Prices and limits come from the vendors. Everything below is an estimate with no source: a starting point to overwrite with what you measure.</p>
          <div className="models">
            {(['main', 'cheap'] as const).map((role) => {
              const m = catalog.byId[params[role]], t = m.tiers[0]
              return <div key={role}><label htmlFor={`${role}-model`}>{role === 'main' ? 'Main model' : 'Cheap model'}</label>
                <select id={`${role}-model`} value={params[role]} onChange={(e) => { const id = e.target.value; setGrowth(null); setScenario(null); setMorph((x) => x + 1); setParams((p) => withModel(p, role, id, catalog)) }}>{[...new Set(catalog.models.map((x) => x.vendor))].map((v) => <optgroup key={v} label={v}>{catalog.models.filter((x) => x.vendor === v).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</select>
                <p className="hint">${t.input} in, ${t.output} out, ${t.cacheRead} cached, per million tokens{t.upTo ? ` up to ${compact(t.upTo)}-token prompts; $${m.tiers[1].input} in and $${m.tiers[1].output} out above that` : ''}. <a href={catalog.sources[m.source].url} target="_blank" rel="noreferrer">{catalog.sources[m.source].title}, read {catalog.sources[m.source].checkedOn}</a></p></div>
            })}
          </div>
          <div className="groups">{GROUPS.map((g) => <details key={g.id}><summary>{g.name}<span>{FIELDS.filter((f) => f.group === g.id).slice(0, 2).map((f) => `${f.label.toLowerCase()} ${show(f, params[f.key])}`).join(', ')}</span></summary><div className="grid-controls">{FIELDS.filter((f) => f.group === g.id).map((f) => <Control key={f.key} id={f.key} value={params[f.key]} onChange={change} badge="estimate" />)}</div></details>)}</div>
        </section>

        <section className="block" aria-labelledby="record-title">
          <div className="block-head"><h2 id="record-title">Decision record</h2><div className="tools"><button type="button" className="button" onClick={() => copy('record')}>{copied === 'record' ? 'Copied' : 'Copy markdown'}</button><button type="button" className="button solid" onClick={download}>Download .md</button></div></div>
          <p className="lead">A draft ADR with the options, the reason, the assumptions to verify and the numbers at which to revisit it.</p>
          <pre className="record" tabIndex={0} aria-label="Decision record, markdown">{record}</pre>
        </section>

        <section className="block" aria-labelledby="source-title">
          <h2 id="source-title">Sources and method</h2>
          <ul className="sources">{Object.values(catalog.sources).map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>, read {s.checkedOn}</li>)}</ul>
          <ul className="method">
            <li>Cache hits assume requests and document updates arrive at random. A hit needs the previous request inside the cache window and no update in between.</li>
            <li>Each design is shown in its plain form. Combining them, for example batch with caching, can cost less than any of these.</li>
            <li>Escalated questions are assumed to be the hard ones, so a cheap model first can approach the main model&rsquo;s accuracy but never beat it.</li>
            <li>Waits are averages. Slow outliers, rate limits, retries, taxes and negotiated discounts are left out.</li>
            <li>Tokens are counted differently by each vendor. Comparing vendors on the same token count is an approximation.</li>
          </ul>
        </section>
      </main>
      <p className="toast" role="status">{copied === 'failed' ? 'The browser blocked copying. Copy the address bar instead.' : ''}</p>
      <Worked open={open} onClose={() => setOpen(null)} engine={engine} params={params} catalog={catalog} />
    </>
  )
}
