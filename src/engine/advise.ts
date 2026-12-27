import { FAILS, HOW, NAMES, RISKS, duration, percent, show, usd } from './format'
import { ARCHS, type Arch, type Engine, type Result } from './model'
import { FIELD, FIELDS, type Params } from './params'
import type { Catalog } from './prices'
import { tippingPoints, type Tip } from './sweep'

export interface Advice { pick: Result | null; runnerUp: Result | null; ranked: Result[]; reasons: string[]; tips: Tip[] }

export function failureText(r: Result, p: Params): string {
  return r.failures.map((f) =>
    f === 'wait' ? `${FAILS.wait}: ${duration(r.wait)}, limit ${duration(p.maxWait)}`
      : f === 'accuracy' ? `${FAILS.accuracy}: ${percent(r.accuracy)}, need ${percent(p.minAccuracy)}`
        : FAILS.context).join('. ')
}

export function tipText(t: Tip): string {
  const f = FIELD[t.key], to = t.to ? NAMES[t.to] : 'nothing here meets the requirements'
  return `${f.label} ${t.direction === 'above' ? 'at' : 'down to'} ${show(f, t.at)}: ${t.to ? `${to} becomes cheapest` : to}`
}

export function advise(engine: Engine, p: Params, withTips = true): Advice {
  const all = engine.all(p)
  const order = (a: Result, b: Result) => a.total - b.total || ARCHS.indexOf(a.arch) - ARCHS.indexOf(b.arch)
  const fit = all.filter((r) => r.failures.length === 0).sort(order), out = all.filter((r) => r.failures.length > 0).sort(order)
  const index = engine.winner(p)
  const pick = index < 0 ? null : all[index]
  const ranked = [...(pick ? [pick] : []), ...fit.filter((r) => r !== pick), ...out]
  const runnerUp = pick ? fit.find((r) => r !== pick) ?? null : null
  const reasons: string[] = []
  if (pick) {
    if (runnerUp) {
      const gap = runnerUp.total - pick.total
      const close = gap < pick.total * 0.1
      reasons.push(close
        ? `${NAMES[runnerUp.arch]} costs nearly the same (${usd(gap)} a month more), so let your team's experience decide between them.`
        : `${NAMES[runnerUp.arch]} is the next best at ${usd(runnerUp.total)} a month, ${usd(gap)} more.`)
    } else reasons.push('It is the only option that meets your requirements.')
    const cheaper = out.filter((r) => r.total < pick.total)
    for (const r of cheaper) reasons.push(`${NAMES[r.arch]} would cost ${usd(r.total)}, but it is ruled out. ${failureText(r, p)}.`)
  } else {
    reasons.push('No option meets every requirement. Loosen the limit that rules out the one you would like to use:')
    for (const r of out) reasons.push(`${NAMES[r.arch]}: ${failureText(r, p)}.`)
  }
  return { pick, runnerUp, ranked, reasons, tips: withTips ? tippingPoints(engine, p) : [] }
}

const cell = (s: string) => s.replaceAll('|', '\\|')

/** A decision record a team can commit: context, options, decision, and when to look again. */
export function adr(engine: Engine, p: Params, catalog: Catalog, today: string, link: string): string {
  const a = advise(engine, p), main = catalog.byId[p.main], cheap = catalog.byId[p.cheap]
  const row = (key: keyof typeof FIELD) => `| ${FIELD[key].label} | ${show(FIELD[key], p[key])} |`
  const load = FIELDS.filter((f) => f.basis === 'yours' && !(p.ownDocs === 1 && (f.key === 'sets' || f.key === 'updates')))
  const used = [...new Set([main.source, main.cacheSource, main.limitsSource, cheap.source, cheap.cacheSource, cheap.limitsSource, catalog.embedding.source, 'anthropic-batch'])]
  const pick = a.pick
  return [
    `# ADR: ${pick ? `Use ${NAMES[pick.arch].toLowerCase().replace('(rag)', '(RAG)')}` : 'LLM architecture not decided'}`, '',
    `- Status: Draft`, `- Date: ${today}`, `- Prices checked: ${catalog.checkedOn}`, '',
    '## Context', '',
    `${p.ownDocs === 1 ? 'Every request brings its own document.' : 'Requests share the same document sets.'} Main model: ${main.name}. Cheap model: ${cheap.name}.`, '',
    '| Workload | Value |', '| --- | --- |', ...load.map((f) => row(f.key)), '',
    '## Options', '',
    '| Option | Cost a month | Average wait (estimate) | Accuracy (assumed) | Meets requirements |', '| --- | ---: | ---: | ---: | --- |',
    ...a.ranked.map((r) => `| ${NAMES[r.arch]} | ${usd(r.total)} | ${r.arch === 'batch' ? 'up to 24 h' : duration(r.wait)} | ${percent(r.accuracy)} | ${r.failures.length ? cell(failureText(r, p)) : 'Yes'} |`), '',
    'Cost includes tokens, upkeep of extra components and the cost of fixing wrong answers.', '',
    '## Decision', '',
    pick ? `Use ${NAMES[pick.arch]}. ${HOW[pick.arch]} Expected cost ${usd(pick.total)} a month: ${usd(pick.tokensUsd)} tokens, ${usd(pick.upkeepUsd)} upkeep, ${usd(pick.errorsUsd)} fixing wrong answers.` : 'None yet.', '',
    ...a.reasons.map((r) => `- ${r}`), '',
    '## Consequences', '',
    pick ? `- ${RISKS[pick.arch]}` : '- A requirement or the workload has to change first.',
    ...(a.runnerUp ? [`- Fallback if this does not work out: ${NAMES[a.runnerUp.arch]}.`] : []), '',
    '## Revisit when', '',
    ...(a.tips.length ? a.tips.slice(0, 6).map((t) => `- ${tipText(t)} (now ${show(FIELD[t.key], p[t.key])}).`) : ['- No single change within the explored ranges alters the decision.']), '',
    '## Assumptions to verify', '',
    'These are estimates, not measurements. Replace them with your own numbers before relying on the decision.', '',
    '| Assumption | Value |', '| --- | --- |', ...FIELDS.filter((f) => f.basis === 'estimate').map((f) => row(f.key)), '',
    '## Price sources', '',
    ...used.map((id) => `- [${catalog.sources[id].title}](${catalog.sources[id].url}), read ${catalog.sources[id].checkedOn}`), '',
    `[Open this scenario](${link})`, '',
  ].join('\n')
}
