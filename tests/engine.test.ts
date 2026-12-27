import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ARCHS, Engine, FIELD, FIELDS, SCENARIOS, adr, advise, breakEvenHitRate, catalogOn, chart, crossings, decode, encode, hitRate, spans, tierFor, tippingPoints, toPosition, toValue, type Params } from '../src/engine'

const catalog = catalogOn('2026-12-22'), engine = new Engine(catalog)
const manual = SCENARIOS[0].params
const flat: Params = { ...manual, requests: 10_000, corpus: 100_000, instructions: 1_000, question: 200, answer: 500, thinking: 0, updates: 0, errorCost: 0, upkeep: 0 }
const total = (a: (typeof ARCHS)[number], p: Params) => engine.evaluate(a, p).total

const params: fc.Arbitrary<Params> = fc.record({
  main: fc.constantFrom(...catalog.models.map((m) => m.id)), cheap: fc.constantFrom(...catalog.models.map((m) => m.id)),
  ownDocs: fc.constantFrom(0, 1),
  ...Object.fromEntries(FIELDS.map((f) => [f.key, fc.double({ min: 0, max: 1, noNaN: true }).map((t) => toValue(f, t))])),
}) as unknown as fc.Arbitrary<Params>

describe('worked by hand', () => {
  it('long context on Sonnet 5.6', () => {
    // 101,200 tokens x $2/M = $0.2024; 500 x $10/M = $0.005; x 10,000 requests
    expect(total('long', flat)).toBeCloseTo(2074, 6)
  })
  it('batch is the same at half price', () => expect(total('batch', flat)).toBeCloseTo(1037, 6))
  it('a warm cache reads the prefix at 0.05x', () => {
    // One hour of traffic so dense that every request hits: 101,000 x $0.10/M + 200 x $2/M + $0.005 = $0.0155
    const p = { ...flat, requests: 10_000_000, activeHours: 20 }
    expect(total('cached', p) / p.requests).toBeCloseTo(0.0155, 6)
  })
  it('a cache nobody reads costs the write premium', () => {
    // No second request inside any window: 101,000 x $2.50/M + 200 x $2/M + $0.005 = $0.2579
    expect(total('cached', { ...flat, requests: 100, sets: 100_000 }) / 100).toBeCloseTo(0.2579, 4)
  })
  it('retrieval sends 5,200 tokens and keeps an index', () => {
    // instructions 1,000: 45 requests an hour keeps the 5-minute cache warm 1 - e^-(45.45/12) = 97.7% of the time
    const h = 1 - Math.exp(-(10_000 / 220) / 12)
    const h60 = 1 - Math.exp(-(10_000 / 220))
    const perToken = Math.min(h * 0.1 + (1 - h) * 2.5, h60 * 0.1 + (1 - h60) * 4)
    const tokens = 10_000 * (1000 * perToken + 4200 * 2 + 500 * 10) / 1e6
    const index = ((1 / 12) * 100_000 * 0.02 + 10_000 * 200 * 0.02) / 1e6
    expect(total('rag', flat)).toBeCloseTo(tokens + index, 6)
  })
  it('routing pays the cheap model always and the main one for the escalated share', () => {
    const p = { ...flat, ownDocs: 1, corpus: 1_000, instructions: 0, cheapAccuracy: 0.8, catchRate: 0.9, falseAlarm: 0.05 }
    // escalated 0.2 x 0.9 + 0.8 x 0.05 = 0.22; cheap 1,200 x $0.10 + 500 x $0.50 = $370/M; main 1,200 x $2 + 500 x $10 = $7,400/M
    const r = engine.evaluate('routing', p)
    expect(r.escalated).toBeCloseTo(0.22, 10)
    expect(r.total).toBeCloseTo((10_000 * (370 + 0.22 * 7400)) / 1e6, 8)
    // 0.8 + 0.9 x (0.95 - 0.8)
    expect(r.accuracy).toBeCloseTo(0.935, 10)
  })
  it('an agent loop resends its history, mostly from cache', () => {
    const p = { ...flat, instructions: 1_000, question: 215, agentSteps: 3, toolTokens: 1_300, stepOutput: 200 }
    // prompts 1,500 / 3,000 / 4,500 (285 tool tokens): written 4,500, read 1,500 + 3,000, output 200 + 200 + 500
    expect(total('agent', p)).toBeCloseTo((10_000 * (4500 * 2.5 + 4500 * 0.1 + 900 * 10)) / 1e6, 8)
  })
  it('wrong answers cost money', () => {
    expect(engine.evaluate('long', { ...flat, errorCost: 0.1 }).errorsUsd).toBeCloseTo(10_000 * 0.05 * 0.1, 8)
  })
})

describe('price rules from the vendors', () => {
  const haiku = catalog.byId['claude-haiku-5-5']
  it('moves a whole Haiku 5.5 request to the higher tier above 100,000 prompt tokens', () => {
    expect(tierFor(haiku, 100_000).input).toBe(0.1)
    expect(tierFor(haiku, 100_001).input).toBe(0.5)
    const p = { ...flat, main: haiku.id, instructions: 0, question: 0, answer: 0, corpus: 100_000 }
    expect(total('long', { ...p, corpus: 100_001 }) / total('long', p)).toBeCloseTo(5, 3)
  })
  it('cache reads are 0.05x on Opus 5.6 and Sonnet 5.6 and 0.1x on Haiku 5.5, writes 1.25x and 2x', () => {
    for (const [id, m] of [['claude-opus-5-6', 0.05], ['claude-sonnet-5-6', 0.05], ['claude-haiku-5-5', 0.1]] as const)
      for (const t of catalog.byId[id].tiers) {
        expect(t.cacheRead / t.input).toBeCloseTo(m, 10)
        expect(t.writes.map((w) => w.price / t.input)).toEqual([1.25, 2])
      }
  })
  it('a 5-minute cache pays after one read, a 1-hour cache after two', () => {
    const t = catalog.byId['claude-sonnet-5-6'].tiers[0]
    const pays = (write: number, reads: number) => write + reads * t.cacheRead < (1 + reads) * t.input
    expect([pays(2.5, 0), pays(2.5, 1)]).toEqual([false, true])
    expect([pays(4, 1), pays(4, 2)]).toEqual([false, true])
  })
  it('applies the announced Gemini cache-write price on its date, not before', () => {
    const write = (d: string) => catalogOn(d).byId['gemini-4-neon'].tiers[0].writes[0].price
    expect(write('2027-01-11')).toBe(3)
    expect(write('2027-01-12')).toBe(3.75)
  })
  it('does not cache below the minimum length', () => {
    const p = { ...flat, corpus: 200, instructions: 300 }
    expect(total('cached', p)).toBeCloseTo(total('long', p), 10)
  })
  it('rules out a prompt larger than the context window', () => {
    expect(engine.evaluate('long', { ...flat, corpus: 1_200_000 }).failures).toContain('context')
    expect(engine.evaluate('rag', { ...flat, corpus: 1_200_000 }).failures).not.toContain('context')
  })
  it('batch qualifies only when 24 hours is acceptable', () => {
    expect(engine.evaluate('batch', { ...flat, maxWait: 3600 }).failures).toContain('wait')
    expect(engine.evaluate('batch', { ...flat, maxWait: 86_400 }).failures).not.toContain('wait')
  })
})

describe('properties', () => {
  it('caching with no reads never beats not caching', () => {
    fc.assert(fc.property(params, (p) => {
      const quiet = { ...p, requests: 100, sets: 100_000, activeHours: 730, instructions: 0, ownDocs: 0 }
      expect(total('cached', quiet)).toBeGreaterThanOrEqual(total('long', quiet) * (1 - 1e-4))
    }))
    for (const m of catalog.models) for (const t of m.tiers) for (const w of t.writes) expect(w.price).toBeGreaterThanOrEqual(t.input)
  })
  it('hit rate stays within 0..1, rises with traffic and falls with updates', () => {
    const x = fc.double({ min: 0, max: 1e5, noNaN: true })
    fc.assert(fc.property(x, x, x, fc.constantFrom(1 / 12, 1, 12), (a, more, u, w) => {
      const h = hitRate(a, u, w)
      expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThanOrEqual(1)
      expect(hitRate(a + more, u, w)).toBeGreaterThanOrEqual(h - 1e-12)
      expect(hitRate(a, u + more, w)).toBeLessThanOrEqual(h + 1e-12)
    }))
  })
  it('hit rate formula matches a simulation', () => {
    let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const a = 12, u = 3, w = 1 / 12; let t = 0, hits = 0, nextUpdate = -Math.log(random()) / u; const N = 200_000
    for (let i = 0; i < N; i++) {
      const gap = -Math.log(random()) / a; t += gap
      let stale = false; while (nextUpdate < t) { stale = true; nextUpdate += -Math.log(random()) / u }
      if (gap < w && !stale) hits++
    }
    expect(hits / N).toBeCloseTo(hitRate(a, u, w), 2)
  })
  it('at the break-even hit rate the cached and uncached prefix cost the same', () => {
    for (const m of catalog.models) for (const t of m.tiers) for (const w of t.writes) {
      const h = breakEvenHitRate(t, w.price)
      expect(h * t.cacheRead + (1 - h) * w.price).toBeCloseTo(t.input, 10)
    }
  })
  it('the worked calculation is the calculation: lines add up to the total, factors multiply to the line', () => {
    fc.assert(fc.property(params, (p) => {
      for (const a of ARCHS) {
        const t = engine.trace(a, p), fast = engine.evaluate(a, p)
        expect(Math.abs(t.total - fast.total)).toBeLessThanOrEqual(1e-9 * Math.max(1, t.total))
        expect([t.accuracy, t.failures]).toEqual([fast.accuracy, fast.failures])
        const sum = t.lines.reduce((s, l) => s + l.usd, 0)
        expect(Math.abs(sum - t.total)).toBeLessThanOrEqual(1e-9 * Math.max(1, t.total))
        for (const l of t.lines) expect((l.count * l.amount * l.price) / (l.kind === 'tokens' ? 1e6 : 1)).toBeCloseTo(l.usd, 6)
        expect(t.waits.reduce((s, l) => s + l.seconds, 0)).toBeCloseTo(t.wait, 6)
      }
    }), { numRuns: 200 })
  })
  it('more requests never cost less, and nothing is negative or NaN', () => {
    fc.assert(fc.property(params, (p) => {
      for (const a of ARCHS) {
        const one = total(a, p), two = total(a, { ...p, requests: p.requests * 2 })
        expect(Number.isFinite(one) && one >= 0).toBe(true)
        // Denser traffic warms the cache, so a cached bill may grow slowly, but tokens still add up elsewhere.
        if (a !== 'cached' && a !== 'routing' && a !== 'rag') expect(two).toBeGreaterThanOrEqual(one)
      }
    }))
  })
  it('sending doubtful answers on never beats the better model', () => {
    fc.assert(fc.property(params, (p) => { expect(engine.evaluate('routing', p).accuracy).toBeLessThanOrEqual(Math.max(p.mainAccuracy, p.cheapAccuracy) + 1e-12) }))
  })
  it('the winner is feasible and no feasible option is cheaper', () => {
    fc.assert(fc.property(params, (p) => {
      const w = engine.winner(p), all = engine.all(p), ok = all.filter((r) => r.failures.length === 0)
      if (w < 0) { expect(ok).toHaveLength(0); return }
      expect(all[w].failures).toHaveLength(0)
      for (const r of ok) expect(r.total).toBeGreaterThanOrEqual(all[w].total * (1 - 1e-6))
    }))
  })
})

describe('break-even points', () => {
  it('the answer really changes at every tipping point, and not just before it', () => {
    for (const s of SCENARIOS) for (const tip of tippingPoints(engine, s.params)) {
      const w = (v: number) => { const i = engine.winner({ ...s.params, [tip.key]: v }); return i < 0 ? null : ARCHS[i] }
      const f = FIELD[tip.key], back = tip.direction === 'above' ? -1 : 1
      expect(w(tip.at), `${s.id} ${tip.key}`).toBe(tip.to)
      expect(tip.to).not.toBe(tip.from)
      // Counts are whole numbers, so walk back until the value really differs.
      let t = toPosition(f, tip.at), before = tip.at
      while (before === tip.at) { t += back * 0.002; before = toValue(f, t) }
      expect(w(before), `${s.id} ${tip.key} before`).toBe(tip.from)
    }
  })
  it('spans tile the whole range without gaps', () => {
    for (const s of SCENARIOS) for (const key of ['requests', 'corpus', 'answer', 'errorCost'] as const) {
      const list = spans(engine, s.params, key)
      expect(list[0].from).toBe(FIELD[key].min); expect(list.at(-1)!.to).toBe(FIELD[key].max)
      for (let i = 1; i < list.length; i++) { expect(list[i].from).toBe(list[i - 1].to); expect(list[i].arch).not.toBe(list[i - 1].arch) }
    }
  })
  it('two options cost the same at their crossing', () => {
    // retrieval carries $100 upkeep, long context none: they meet at a computable volume
    const p = { ...flat, upkeep: 50, instructions: 0 }
    const saving = ((100_200 - 4_200) * 2 - 200 * 0.02) / 1e6
    const fixed = 100 + (100_000 * 0.02) / 12 / 1e6
    const [at] = crossings(engine, p, 'requests', 'long', 'rag')
    expect(at).toBeCloseTo(fixed / saving, -1)
  })
  it('the map agrees with the engine', () => {
    const p = SCENARIOS[0].params, rows = 40, map = chart(engine, p, rows)
    let checked = 0
    map.rows.forEach((row, r) => {
      const corpus = 200 * Math.pow(50_000, 1 - (r + 0.5) / rows)
      for (let i = 0; i < row.count; i++) {
        const from = row.x[i], to = i + 1 < row.count ? row.x[i + 1] : 1
        if (to - from < 0.01) continue
        const requests = 100 * Math.pow(100_000, (from + to) / 2)
        if (engine.winner({ ...p, corpus, requests }) === row.who[i]) checked++; else checked -= 100
      }
    })
    expect(checked).toBeGreaterThan(rows - 1)
  })
})

describe('links and records', () => {
  it('a link restores the exact scenario', () => {
    fc.assert(fc.property(params, (p) => { expect(decode('#' + encode(p, '2026-12-22'), catalog)!.params).toEqual(p) }))
  })
  it('a tampered link cannot reach the engine with nonsense', () => {
    const d = decode('#v=1&main=constructor&cheap=evil&requests=1e99&corpus=-5&answer=abc&question=&recall=9&agentSteps=2.7', catalog)!
    expect(d.params.main).toBe(manual.main); expect(d.params.requests).toBe(10_000_000); expect(d.params.corpus).toBe(200)
    expect(d.params.recall).toBe(1); expect(d.params.agentSteps).toBe(3)
    expect(d.ignored).toEqual(expect.arrayContaining(['main', 'cheap', 'answer', 'question']))
    expect(decode('#hello', catalog)).toBeNull()
  })
  it('the decision record names the pick, the limits, the tipping points and every price source', () => {
    for (const s of SCENARIOS) {
      const text = adr(engine, s.params, catalog, '2026-12-22', 'https://example.test/#v=1'), a = advise(engine, s.params)
      expect(a.pick, s.id).not.toBeNull()
      for (const h of ['Context', 'Options', 'Decision', 'Consequences', 'Revisit when', 'Assumptions to verify', 'Price sources']) expect(text).toContain(`## ${h}`)
      expect(text).toContain('https://platform.claude.com/docs/en/about-claude/pricing')
      expect(text).not.toMatch(/undefined|NaN|Infinity/)
    }
  })
})
