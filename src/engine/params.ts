import type { Catalog, Speed } from './prices'

/** Everything the engine reads. Flat on purpose: any numeric field can be swept, shared or cited. */
export interface Params {
  // Workload
  requests: number
  /** 0: requests share document sets. 1: every request brings its own document. */
  ownDocs: number
  sets: number
  corpus: number
  instructions: number
  question: number
  answer: number
  updates: number
  maxWait: number
  minAccuracy: number
  errorCost: number
  // Models
  main: string
  cheap: string
  // Assumptions
  thinking: number
  activeHours: number
  mainAccuracy: number
  cheapAccuracy: number
  catchRate: number
  falseAlarm: number
  retrieved: number
  recall: number
  changedShare: number
  agentSteps: number
  toolTokens: number
  stepOutput: number
  agentRecall: number
  upkeep: number
  mainTtft: number
  mainTps: number
  cheapTtft: number
  cheapTps: number
  prefillTps: number
  cachedPrefill: number
  retrievalSec: number
  toolSec: number
}

export type NumericKey = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params]
export type Unit = 'count' | 'tokens' | 'share' | 'usd' | 'seconds' | 'rate' | 'hours'
export interface Field {
  key: NumericKey; label: string; hint: string; unit: Unit
  min: number; max: number; scale: 'log' | 'linear'; step?: number
  group: 'load' | 'limits' | 'quality' | 'retrieval' | 'agent' | 'traffic' | 'speed'
  /** 'yours' = describes your system. 'estimate' = our placeholder: no source, measure it. */
  basis: 'yours' | 'estimate'
}

const f = (key: NumericKey, group: Field['group'], label: string, hint: string, unit: Unit, min: number, max: number, scale: Field['scale'], step?: number, basis: Field['basis'] = 'estimate'): Field =>
  ({ key, group, label, hint, unit, min, max, scale, step, basis })

export const FIELDS: Field[] = [
  f('requests', 'load', 'Requests a month', 'Every question, extraction or task sent to the system.', 'count', 100, 10_000_000, 'log', undefined, 'yours'),
  f('corpus', 'load', 'Document size', 'Tokens a request may need to draw on. A page of text is roughly 600.', 'tokens', 200, 10_000_000, 'log', undefined, 'yours'),
  f('answer', 'load', 'Answer length', 'Tokens the reader sees.', 'tokens', 10, 20_000, 'log', undefined, 'yours'),
  f('updates', 'load', 'Document updates a month', 'Each one throws away the cached prompt and re-indexes what changed.', 'count', 0, 10_000, 'log', undefined, 'yours'),
  f('maxWait', 'limits', 'Longest acceptable wait', 'Until the whole answer is there. Batch only qualifies at 24 hours.', 'seconds', 1, 86_400, 'log', undefined, 'yours'),
  f('minAccuracy', 'limits', 'Accuracy needed', 'Share of answers that must be right.', 'share', 0.5, 0.99, 'linear', 0.01, 'yours'),
  f('errorCost', 'limits', 'Cost of a wrong answer', 'What it costs you to notice and fix one.', 'usd', 0, 100, 'log', undefined, 'yours'),
  f('sets', 'load', 'Separate document sets', 'One per customer or manual. Each needs its own cache entry.', 'count', 1, 100_000, 'log', undefined, 'yours'),
  f('instructions', 'load', 'Fixed instructions', 'System prompt, schema and examples, the same on every request.', 'tokens', 0, 100_000, 'log', undefined, 'yours'),
  f('question', 'load', 'Question length', 'The part that is new each time.', 'tokens', 0, 50_000, 'log', undefined, 'yours'),

  f('mainAccuracy', 'quality', 'Main model accuracy', 'With the right text in front of it. Take this from your own evals.', 'share', 0.5, 1, 'linear', 0.01),
  f('cheapAccuracy', 'quality', 'Cheap model accuracy', 'Same test, cheaper model.', 'share', 0.2, 1, 'linear', 0.01),
  f('catchRate', 'quality', 'Cheap mistakes caught', 'Share of wrong cheap answers your check sends on to the main model.', 'share', 0, 1, 'linear', 0.01),
  f('falseAlarm', 'quality', 'Good answers sent on', 'Share of right cheap answers escalated for nothing.', 'share', 0, 1, 'linear', 0.01),
  f('thinking', 'quality', 'Thinking tokens per answer', 'Billed as output, never shown to the reader.', 'tokens', 0, 20_000, 'log'),

  f('retrieved', 'retrieval', 'Text retrieved per question', 'Chunks times chunk size.', 'tokens', 200, 100_000, 'log'),
  f('recall', 'retrieval', 'Retrieval finds the answer', 'Share of questions where the right chunk is in that text.', 'share', 0.3, 1, 'linear', 0.01),
  f('changedShare', 'retrieval', 'Re-embedded per update', 'Share of the document set one update touches.', 'share', 0, 1, 'linear', 0.01),

  f('agentSteps', 'agent', 'Model calls per task', 'Including the final answer.', 'count', 2, 60, 'linear', 1),
  f('toolTokens', 'agent', 'Tokens per tool result', 'Every one stays in the prompt for the rest of the loop.', 'tokens', 50, 50_000, 'log'),
  f('stepOutput', 'agent', 'Output per tool call', 'Thinking and the call itself.', 'tokens', 10, 10_000, 'log'),
  f('agentRecall', 'agent', 'Agent finds the answer', 'Share of tasks where the loop reaches the right text.', 'share', 0.3, 1, 'linear', 0.01),

  f('activeHours', 'traffic', 'Active hours a month', 'Requests are spread over these. Denser traffic keeps the cache warm.', 'hours', 20, 730, 'linear', 10),
  f('upkeep', 'traffic', 'Upkeep per moving part', 'Monthly cost of hosting and minding one extra component.', 'usd', 0, 5_000, 'log'),

  f('mainTtft', 'speed', 'Main model, first token', 'Before any prompt reading time.', 'seconds', 0.1, 20, 'log'),
  f('mainTps', 'speed', 'Main model, tokens a second', 'Output speed.', 'rate', 5, 1000, 'log'),
  f('cheapTtft', 'speed', 'Cheap model, first token', 'Before any prompt reading time.', 'seconds', 0.1, 20, 'log'),
  f('cheapTps', 'speed', 'Cheap model, tokens a second', 'Output speed.', 'rate', 5, 1000, 'log'),
  f('prefillTps', 'speed', 'Prompt reading speed', 'Tokens a second.', 'rate', 500, 200_000, 'log'),
  f('cachedPrefill', 'speed', 'Cached prompt reading time', 'Share of the normal reading time.', 'share', 0, 1, 'linear', 0.01),
  f('retrievalSec', 'speed', 'Search time', 'Embed the question, query the index.', 'seconds', 0, 10, 'linear', 0.05),
  f('toolSec', 'speed', 'Time per tool call', 'Your side of the loop.', 'seconds', 0, 60, 'log'),
]
export const FIELD: Record<NumericKey, Field> = Object.fromEntries(FIELDS.map((x) => [x.key, x])) as Record<NumericKey, Field>

/**
 * Placeholders, not measurements. Vendors publish only a relative label (Moderate, Fast, Fastest),
 * so these three rows exist to give each label a starting number the reader is asked to replace.
 */
export const SPEED_PLACEHOLDER: Record<Speed, { ttft: number; tps: number }> = {
  moderate: { ttft: 1.5, tps: 50 },
  fast: { ttft: 1, tps: 80 },
  fastest: { ttft: 0.6, tps: 150 },
}

export function withModel(params: Params, role: 'main' | 'cheap', id: string, catalog: Catalog): Params {
  const speed = SPEED_PLACEHOLDER[catalog.byId[id].speed]
  return role === 'main'
    ? { ...params, main: id, mainTtft: speed.ttft, mainTps: speed.tps }
    : { ...params, cheap: id, cheapTtft: speed.ttft, cheapTps: speed.tps }
}

/** Slider position 0..1 to value and back. Log scales that start at zero keep an exact zero. */
export function toValue(field: Field, t: number): number {
  const x = Math.min(1, Math.max(0, t))
  if (field.scale === 'linear') {
    const v = field.min + x * (field.max - field.min)
    return field.step ? +(Math.round(v / field.step) * field.step).toFixed(6) : v
  }
  if (field.min === 0) {
    const floor = field.unit === 'usd' || field.unit === 'seconds' ? 0.01 : 1
    if (x < 0.02) return 0
    return tidy(floor * Math.pow(field.max / floor, (x - 0.02) / 0.98), field)
  }
  return tidy(field.min * Math.pow(field.max / field.min, x), field)
}
export function toPosition(field: Field, value: number): number {
  if (field.scale === 'linear') return (value - field.min) / (field.max - field.min)
  if (field.min === 0) {
    const floor = field.unit === 'usd' || field.unit === 'seconds' ? 0.01 : 1
    if (value < floor) return 0
    return 0.02 + (0.98 * Math.log(value / floor)) / Math.log(field.max / floor)
  }
  return Math.log(value / field.min) / Math.log(field.max / field.min)
}
/** Three significant digits is all a planning number deserves. */
export function tidy(value: number, field: Field): number {
  const rounded = Number(value.toPrecision(3))
  const whole = field.unit === 'count' || field.unit === 'tokens' || field.unit === 'rate'
  return whole ? Math.round(rounded) : rounded
}
export function clampField(field: Field, value: number): number {
  return Math.min(field.max, Math.max(field.min, value))
}
