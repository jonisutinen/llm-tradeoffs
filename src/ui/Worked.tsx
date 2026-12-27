'use client'
import { useEffect, useRef } from 'react'
import { NAMES, compact, duration, percent, usd, type Arch, type Catalog, type CostLine, type Engine, type Params } from '../engine'

export type Focus = 'cost' | 'wait' | 'accuracy'
const count = (x: number) => (x >= 1000 ? Math.round(x).toLocaleString('en-US') : Number(x.toPrecision(4)).toString())
const price = (x: number) => { const text = String(Number(x.toPrecision(5))); return `$${/\.\d$/.test(text) ? text + '0' : text}` }

function Line({ line, catalog }: { line: CostLine; catalog: Catalog }) {
  const source = line.source ? catalog.sources[line.source] : null
  return (
    <li className="work-line">
      <div className="work-head"><span>{line.label[0].toUpperCase() + line.label.slice(1)}</span><strong>{usd(line.usd)}</strong></div>
      <p className="work-sum">
        <span className="factor"><b>{count(line.count)}</b> {line.countLabel}</span>
        {line.kind !== 'upkeep' && <> × <span className="factor"><b>{line.kind === 'errors' ? percent(line.amount) : count(line.amount)}</b> {line.amountLabel}</span></>}
        {' × '}<span className="factor"><b>{price(line.price)}</b> {line.priceLabel}{line.kind === 'tokens' && ' per million'}</span>
      </p>
      {source && <a href={source.url} target="_blank" rel="noreferrer">{source.title}, read {source.checkedOn}</a>}
    </li>
  )
}

/** The calculation behind a number, line by line, produced by the same run of the engine. */
export function Worked({ open, onClose, engine, params, catalog }: { open: { arch: Arch; focus: Focus } | null; onClose: () => void; engine: Engine; params: Params; catalog: Catalog }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    if (open && !el.open) { el.showModal(); el.querySelector<HTMLElement>(`#work-${open.focus}`)?.scrollIntoView({ block: 'start' }); el.scrollTop = open.focus === 'cost' ? 0 : el.scrollTop }
    if (!open && el.open) el.close()
  }, [open])
  const t = open ? engine.trace(open.arch, params) : null
  return (
    <dialog ref={dialog} className="worked" aria-labelledby="work-title" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) onClose() }}>
      {t && (
        <div className="work-body">
          <header><h2 id="work-title">How {NAMES[t.arch]} adds up</h2><button type="button" className="plain" onClick={onClose}>Close</button></header>
          <section id="work-cost"><h3>Cost a month <strong>{usd(t.total)}</strong></h3><ul>{t.lines.map((l, i) => <Line key={i} line={l} catalog={catalog} />)}</ul></section>
          {t.notes.length > 0 && <section><h3>In between</h3><dl>{t.notes.map((n) => <div key={n.label}><dt>{n.label} <strong>{n.value}</strong></dt><dd>{n.working}</dd></div>)}</dl></section>}
          <section id="work-wait"><h3>Average wait <strong>{t.arch === 'batch' ? 'up to 24 h' : duration(t.wait)}</strong></h3>
            <dl>{t.waits.map((w) => <div key={w.label}><dt>{w.label} <strong>{duration(w.seconds)}</strong></dt><dd>{w.working}</dd></div>)}</dl>
            {t.arch !== 'batch' && <p className="hint">Vendors do not publish these speeds. They are placeholders until you enter your own measurements under Assumptions.</p>}
          </section>
          <section id="work-accuracy"><h3>Accuracy <strong>{percent(t.accuracy)}</strong></h3><p className="hint">{t.accuracyWorking}. Assumed, not measured.</p></section>
          <p className="hint">Largest prompt in this design: {compact(t.promptTokens)} tokens.</p>
        </div>
      )}
    </dialog>
  )
}
