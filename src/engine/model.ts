import type { Params } from './params'
import { tierFor, type Catalog, type Model, type Tier } from './prices'

export const ARCHS = ['long', 'cached', 'batch', 'rag', 'routing', 'agent'] as const
export type Arch = (typeof ARCHS)[number]
export type CostKind = 'tokens' | 'upkeep' | 'errors'

/** One product: count x amount x price, divided by a million for token lines. */
export interface CostLine {
  kind: CostKind; label: string
  count: number; countLabel: string
  amount: number; amountLabel: string
  price: number; priceLabel: string
  usd: number; source?: string
}
export interface WaitLine { label: string; seconds: number; working: string }
export interface Note { label: string; value: string; working: string }
export type Failure = 'context' | 'wait' | 'accuracy'

export interface Result {
  arch: Arch
  total: number; tokensUsd: number; upkeepUsd: number; errorsUsd: number
  wait: number; accuracy: number; hitRate: number; escalated: number; promptTokens: number
  failures: Failure[]
}
export interface Traced extends Result { lines: CostLine[]; waits: WaitLine[]; notes: Note[]; accuracyWorking: string }

/**
 * Collects costs. The same calls feed the map (numbers only) and the worked calculation the
 * reader opens (every factor), so the formula shown is the calculation that was run.
 */
class Ledger {
  tokensUsd = 0; upkeepUsd = 0; errorsUsd = 0; wait = 0
  lines: CostLine[] | null = null; waits: WaitLine[] | null = null; notes: Note[] | null = null
  accuracyWorking = ''
  reset(trace: boolean) {
    this.tokensUsd = this.upkeepUsd = this.errorsUsd = this.wait = 0
    this.lines = trace ? [] : null; this.waits = trace ? [] : null; this.notes = trace ? [] : null
    this.accuracyWorking = ''
  }
  tokens(label: string, count: number, countLabel: string, tokens: number, price: number, priceLabel: string, source?: string) {
    const usd = (count * tokens * price) / 1e6
    this.tokensUsd += usd
    if (this.lines && usd !== 0) this.lines.push({ kind: 'tokens', label, count, countLabel, amount: tokens, amountLabel: 'tokens', price, priceLabel, usd, source })
  }
  upkeep(parts: number, each: number, label: string) {
    const usd = parts * each
    this.upkeepUsd += usd
    if (this.lines && usd !== 0) this.lines.push({ kind: 'upkeep', label, count: parts, countLabel: 'moving parts', amount: 1, amountLabel: 'month', price: each, priceLabel: 'upkeep each', usd })
  }
  errors(requests: number, accuracy: number, each: number) {
    const usd = requests * (1 - accuracy) * each
    this.errorsUsd += usd
    if (this.lines && usd !== 0) this.lines.push({ kind: 'errors', label: 'Fixing wrong answers', count: requests, countLabel: 'requests', amount: 1 - accuracy, amountLabel: 'wrong', price: each, priceLabel: 'to fix one', usd })
  }
  seconds(label: string, seconds: number, working: string) {
    this.wait += seconds
    if (this.waits) this.waits.push({ label, seconds, working })
  }
}

const n = (x: number, digits = 3) => (Math.abs(x) >= 1000 ? Math.round(x).toLocaleString('en-US') : String(Number(x.toPrecision(digits))))

/**
 * Chance that a request finds its prefix in the cache.
 * Requests and document updates arrive at random (Poisson) at `arrivals` and `updates` per hour. A
 * hit needs the previous request within the window (each read renews it) and no update in between.
 */
export function hitRate(arrivals: number, updates: number, windowHours: number): number {
  const all = arrivals + updates
  return all <= 0 ? 0 : (arrivals / all) * -Math.expm1(-all * windowHours)
}

/** Reads per write at which a cache pays for itself: the hit rate where cached equals uncached. */
export function breakEvenHitRate(tier: Tier, writePrice: number): number {
  return Math.max(0, (writePrice - tier.input) / (writePrice - tier.cacheRead))
}

interface Leg { cached: boolean; hit: number; write: number; minutes: number; tier: Tier }
const leg: Leg = { cached: false, hit: 0, write: 0, minutes: 0, tier: null as unknown as Tier }

/** Picks the cache window with the lowest expected prefix price. `force` keeps it even at a loss. */
function planCache(model: Model, prefix: number, prompt: number, arrivals: number, updates: number, force: boolean): Leg {
  const tier = tierFor(model, prompt)
  leg.tier = tier; leg.cached = false; leg.hit = 0; leg.write = 0; leg.minutes = 0
  if (prefix < model.minCache || prefix <= 0) return leg
  let best = force ? Infinity : tier.input
  for (const w of tier.writes) {
    const h = hitRate(arrivals, updates, w.minutes / 60)
    const perToken = h * tier.cacheRead + (1 - h) * w.price
    if (perToken < best) { best = perToken; leg.cached = true; leg.hit = h; leg.write = w.price; leg.minutes = w.minutes }
  }
  return leg
}

export class Engine {
  private ledger = new Ledger()
  constructor(readonly catalog: Catalog) {}

  private call(who: string, model: Model, count: number, countLabel: string, prefix: number, tail: number, output: number, plan: Leg) {
    const L = this.ledger, t = plan.tier
    if (!L.lines) {
      // Map path: the same products without building labels. A property test holds the two equal.
      const input = plan.cached
        ? count * plan.hit * prefix * t.cacheRead + count * (1 - plan.hit) * prefix * plan.write + count * tail * t.input
        : count * (prefix + tail) * t.input
      L.tokensUsd += (input + count * output * t.output) / 1e6
      return
    }
    if (plan.cached) {
      L.tokens(`${who}read from cache`, count * plan.hit, countLabel, prefix, t.cacheRead, 'cache read', model.source)
      L.tokens(`${who}written to cache`, count * (1 - plan.hit), countLabel, prefix, plan.write, `${plan.minutes >= 60 ? plan.minutes / 60 + '-hour' : plan.minutes + '-minute'} cache write`, model.source)
      L.tokens(`${who}fresh input`, count, countLabel, tail, t.input, 'input', model.source)
    } else {
      L.tokens(`${who}input`, count, countLabel, prefix + tail, t.input, 'input', model.source)
    }
    L.tokens(`${who}output`, count, countLabel, output, t.output, 'output', model.source)
  }

  private noteHit(plan: Leg, arrivals: number, updates: number) {
    const notes = this.ledger.notes
    if (!notes || !plan.cached) return
    notes.push({
      label: 'Cache hit rate', value: `${(plan.hit * 100).toFixed(1)}%`,
      working: `${n(arrivals)} requests an hour per cached prompt, ${n(updates)} updates an hour, ${plan.minutes}-minute window: a / (a + u) x (1 - e^-(a + u)t)`,
    })
    notes.push({
      label: 'Hit rate where caching breaks even', value: `${(breakEvenHitRate(plan.tier, plan.write) * 100).toFixed(1)}%`,
      working: `(write $${plan.write} - input $${plan.tier.input}) / (write $${plan.write} - read $${plan.tier.cacheRead})`,
    })
  }

  // Scratch results of the last `run`, so the map can evaluate tens of thousands of points a frame without allocating.
  private accuracy = 0; private hit = 0; private escalated = 0; private promptTokens = 0; private fits = true

  private run(arch: Arch, p: Params, trace: boolean): void {
    const L = this.ledger; L.reset(trace)
    const main = this.catalog.byId[p.main], cheap = this.catalog.byId[p.cheap]
    const own = p.ownDocs === 1
    const R = p.requests
    const output = p.answer + p.thinking
    const perHour = R / p.activeHours
    // What repeats between requests: instructions always, documents only when they are shared.
    const prefix = own ? p.instructions : p.instructions + p.corpus
    const tail = own ? p.corpus + p.question : p.question
    const arrivals = own ? perHour : perHour / p.sets
    const updates = own ? 0 : p.updates / p.activeHours
    const prompt = prefix + tail

    let accuracy = p.mainAccuracy, hit = 0, escalated = 0, contextOk = prompt + output <= main.context, promptTokens = prompt
    const speed = p.prefillTps
    const working = (tokens: number) => `${n(tokens)} tokens / ${n(speed)} a second`

    if (arch === 'long' || arch === 'cached') {
      const plan = arch === 'cached' ? planCache(main, prefix, prompt, arrivals, updates, true) : planCache(main, 0, prompt, 0, 0, false)
      hit = plan.hit
      this.noteHit(plan, arrivals, updates)
      this.call('', main, R, 'requests', prefix, tail, output, plan)
      const slow = tail + prefix * (plan.cached ? 1 - hit + hit * p.cachedPrefill : 1)
      L.seconds('First token', p.mainTtft, 'estimate')
      L.seconds('Reading the prompt', slow / speed, plan.cached && trace ? `${n(prompt)} tokens, cached ones at ${n(p.cachedPrefill * 100)}% of the time: ${working(slow)}` : trace ? working(slow) : '')
      L.seconds('Writing', output / p.mainTps, trace ? `${n(output)} tokens / ${n(p.mainTps)} a second` : '')
      if (trace) L.accuracyWorking = `main model ${pct(p.mainAccuracy)}`
    } else if (arch === 'batch') {
      const t = tierFor(main, prompt), m = this.catalog.batchMultiplier
      L.tokens('input', R, 'requests', prompt, t.input * m, 'batch input', main.source)
      L.tokens('output', R, 'requests', output, t.output * m, 'batch output', main.source)
      L.upkeep(1, p.upkeep, 'Queue and result collection')
      L.seconds('Batch window', 86_400, 'Batches can take up to 24 hours. Anthropic says most finish within 1 hour.')
      if (trace) L.accuracyWorking = `main model ${pct(p.mainAccuracy)}`
    } else if (arch === 'rag') {
      const chunks = Math.min(p.corpus, p.retrieved)
      const recall = p.corpus <= p.retrieved ? 1 : p.recall
      const ragTail = chunks + p.question
      promptTokens = p.instructions + ragTail
      contextOk = promptTokens + output <= main.context
      const plan = planCache(main, p.instructions, promptTokens, perHour, 0, false)
      hit = plan.hit
      this.noteHit(plan, perHour, 0)
      this.call('', main, R, 'requests', p.instructions, ragTail, output, plan)
      const e = this.catalog.embedding
      if (own) L.tokens('indexing new documents', R, 'documents', p.corpus, e.price, 'embedding', e.source)
      else L.tokens('keeping the index current', p.sets * (1 / 12 + p.updates * p.changedShare), 'full re-indexes', p.corpus, e.price, 'embedding', e.source)
      L.tokens('embedding questions', R, 'requests', p.question, e.price, 'embedding', e.source)
      L.upkeep(2, p.upkeep, 'Vector index and ingestion pipeline')
      L.seconds('Search', p.retrievalSec, 'estimate')
      L.seconds('First token', p.mainTtft, 'estimate')
      L.seconds('Reading the prompt', promptTokens / speed, trace ? working(promptTokens) : '')
      L.seconds('Writing', output / p.mainTps, trace ? `${n(output)} tokens / ${n(p.mainTps)} a second` : '')
      accuracy = p.mainAccuracy * recall
      if (trace) L.accuracyWorking = recall === 1 ? `main model ${pct(p.mainAccuracy)}; the whole document fits in the retrieved text` : `main model ${pct(p.mainAccuracy)} x retrieval ${pct(recall)}`
    } else if (arch === 'routing') {
      escalated = (1 - p.cheapAccuracy) * p.catchRate + p.cheapAccuracy * p.falseAlarm
      contextOk = prompt + output <= Math.min(main.context, cheap.context)
      let plan = planCache(cheap, prefix, prompt, arrivals, updates, false)
      hit = plan.hit
      this.noteHit(plan, arrivals, updates)
      this.call('Cheap model, ', cheap, R, 'requests', prefix, tail, output, plan)
      const slowCheap = tail + prefix * (plan.cached ? 1 - plan.hit + plan.hit * p.cachedPrefill : 1)
      plan = planCache(main, prefix, prompt, arrivals * escalated, updates, false)
      this.call('Main model, ', main, R * escalated, 'escalated', prefix, tail, output, plan)
      const slowMain = tail + prefix * (plan.cached ? 1 - plan.hit + plan.hit * p.cachedPrefill : 1)
      L.upkeep(1, p.upkeep, 'The check that decides what to escalate')
      L.seconds('Cheap model', p.cheapTtft + slowCheap / speed + output / p.cheapTps, trace ? `${n(p.cheapTtft)} s first token + ${working(slowCheap)} + ${n(output)} tokens / ${n(p.cheapTps)} a second` : '')
      const second = p.mainTtft + slowMain / speed + output / p.mainTps
      L.seconds('Main model, when needed', escalated * second, trace ? `${pct(escalated)} of requests x ${n(second)} s` : '')
      if (L.notes) L.notes.push({ label: 'Sent on to the main model', value: pct(escalated), working: `wrong ${pct(1 - p.cheapAccuracy)} x caught ${pct(p.catchRate)} + right ${pct(p.cheapAccuracy)} x false alarm ${pct(p.falseAlarm)}` })
      // Hard cases are hard for both models: assume the better model's mistakes all fall where the
      // weaker one fails too. So routing can approach the main model's accuracy but never beat it.
      const gain = p.mainAccuracy - p.cheapAccuracy
      accuracy = p.cheapAccuracy + (gain > 0 ? p.catchRate : p.falseAlarm) * gain
      if (trace) L.accuracyWorking = `cheap model ${pct(p.cheapAccuracy)} + ${gain > 0 ? 'caught' : 'false alarms'} ${pct(gain > 0 ? p.catchRate : p.falseAlarm)} x gap to main model ${pct(gain)}`
    } else {
      this.agent(p, main, R, output, trace)
      const steps = p.agentSteps, growth = p.toolTokens + p.stepOutput
      promptTokens = p.instructions + p.question + main.toolOverhead + (steps - 1) * growth
      contextOk = promptTokens + output <= main.context
      const recall = p.corpus <= (steps - 1) * p.toolTokens ? 1 : p.agentRecall
      accuracy = p.mainAccuracy * recall
      if (trace) L.accuracyWorking = recall === 1 ? `main model ${pct(p.mainAccuracy)}; the tool results can hold the whole document` : `main model ${pct(p.mainAccuracy)} x agent finds it ${pct(recall)}`
    }

    L.errors(R, accuracy, p.errorCost)
    this.accuracy = accuracy; this.hit = hit; this.escalated = escalated; this.promptTokens = promptTokens; this.fits = contextOk
  }

  private tooSlow(p: Params) { return this.ledger.wait > p.maxWait * 1.000001 }
  private tooWrong(p: Params) { return this.accuracy < p.minAccuracy - 1e-9 }

  evaluate(arch: Arch, p: Params): Result { this.run(arch, p, false); return this.result(arch, p) }

  private result(arch: Arch, p: Params): Result {
    const L = this.ledger, failures: Failure[] = []
    if (!this.fits) failures.push('context')
    if (this.tooSlow(p)) failures.push('wait')
    if (this.tooWrong(p)) failures.push('accuracy')
    return {
      arch, total: L.tokensUsd + L.upkeepUsd + L.errorsUsd,
      tokensUsd: L.tokensUsd, upkeepUsd: L.upkeepUsd, errorsUsd: L.errorsUsd,
      wait: L.wait, accuracy: this.accuracy, hitRate: this.hit, escalated: this.escalated, promptTokens: this.promptTokens, failures,
    }
  }

  /** Each call resends everything so far. Cached, the past is a read and only the newest part a write. */
  private agent(p: Params, model: Model, R: number, output: number, trace: boolean) {
    const L = this.ledger, steps = p.agentSteps, growth = p.toolTokens + p.stepOutput
    const base = p.instructions + p.question + model.toolOverhead
    let cachedUsd = 0, plainUsd = 0
    for (let i = 0; i < steps; i++) {
      const size = base + i * growth, before = i === 0 ? 0 : size - growth, t = tierFor(model, size)
      const seen = before >= model.minCache ? before : 0
      plainUsd += size * t.input
      cachedUsd += size >= model.minCache ? seen * t.cacheRead + (size - seen) * t.writes[0].price : size * t.input
    }
    const cached = cachedUsd < plainUsd
    let readTokens = 0
    for (let k = 0; k < model.tiers.length; k++) {
      const t = model.tiers[k]
      let fresh = 0, read = 0, write = 0, out = 0
      for (let i = 0; i < steps; i++) {
        const size = base + i * growth
        if (tierFor(model, size) !== t) continue
        const before = i === 0 ? 0 : size - growth, seen = before >= model.minCache ? before : 0
        if (cached && size >= model.minCache) { read += seen; write += size - seen; readTokens += size - seen + seen * p.cachedPrefill }
        else { fresh += size; readTokens += size }
        out += i === steps - 1 ? output : p.stepOutput
      }
      if (!L.lines) { L.tokensUsd += (R * (read * t.cacheRead + write * t.writes[0].price + fresh * t.input + out * t.output)) / 1e6; continue }
      L.tokens('earlier steps, read from cache', R, 'tasks', read, t.cacheRead, 'cache read', model.source)
      L.tokens('newest step, written to cache', R, 'tasks', write, t.writes[0].price, `${t.writes[0].minutes}-minute cache write`, model.source)
      L.tokens('input, resent every step', R, 'tasks', fresh, t.input, 'input', model.source)
      L.tokens('output, all steps', R, 'tasks', out, t.output, 'output', model.source)
    }
    L.upkeep(2, p.upkeep, 'Tools and loop limits')
    const written = (steps - 1) * p.stepOutput + output
    L.seconds('First tokens', steps * p.mainTtft, trace ? `${steps} calls x ${n(p.mainTtft)} s` : '')
    L.seconds('Reading prompts', readTokens / p.prefillTps, trace ? `${n(readTokens)} tokens / ${n(p.prefillTps)} a second` : '')
    L.seconds('Writing', written / p.mainTps, trace ? `${n(written)} tokens / ${n(p.mainTps)} a second` : '')
    L.seconds('Tools', (steps - 1) * p.toolSec, trace ? `${steps - 1} calls x ${n(p.toolSec)} s` : '')
  }

  all(p: Params): Result[] { return ARCHS.map((a) => this.evaluate(a, p)) }
  trace(arch: Arch, p: Params): Traced {
    this.run(arch, p, true)
    const L = this.ledger
    return { ...this.result(arch, p), lines: L.lines!, waits: L.waits!, notes: L.notes!, accuracyWorking: L.accuracyWorking }
  }

  /** Index of the cheapest architecture that meets every requirement, or -1. Ties go to the simpler one. */
  winner(p: Params): number {
    let best = -1, cost = Infinity
    for (let i = 0; i < ARCHS.length; i++) {
      this.run(ARCHS[i], p, false)
      if (!this.fits || this.tooSlow(p) || this.tooWrong(p)) continue
      const total = this.ledger.tokensUsd + this.ledger.upkeepUsd + this.ledger.errorsUsd
      if (total < cost * (1 - 1e-9)) { best = i; cost = total }
    }
    return best
  }
}
const pct = (x: number) => `${Number((x * 100).toFixed(1))}%`
