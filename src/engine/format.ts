import type { Arch, Failure } from './model'
import type { Field } from './params'

export const NAMES: Record<Arch, string> = {
  long: 'Long context', cached: 'Cached context', batch: 'Batch', rag: 'Retrieval (RAG)', routing: 'Cheap model first', agent: 'Agent loop',
}
export const HOW: Record<Arch, string> = {
  long: 'Send the instructions and the whole document set with every request.',
  cached: 'The same prompt, but the repeated part is stored and read back at a discount.',
  batch: 'The same prompt at half price, answered some time within 24 hours.',
  rag: 'Search an index first and send only the passages that match.',
  routing: 'A cheap model answers; a check sends doubtful answers to the main model.',
  agent: 'The model looks things up with tools, one call at a time, until it can answer.',
}
export const RISKS: Record<Arch, string> = {
  long: 'You pay for the full document set on every request, and a growing one eventually stops fitting.',
  cached: 'Anything that changes early in the prompt, even a timestamp, silently turns every hit into a full-price write.',
  batch: 'No answer time is promised within the 24-hour window, and requests that miss it expire.',
  rag: 'When search misses, the model answers confidently from the wrong passages. Measure retrieval separately.',
  routing: 'It is only as good as the check. Wrong answers the check misses go straight to the user.',
  agent: 'The number of steps varies per task, so cost and waiting time have a long tail. Cap both.',
}

export function usd(x: number): string {
  if (x === 0) return '$0'
  if (x < 0.01) return `$${x.toPrecision(2)}`
  if (x < 100) return `$${x.toFixed(2)}`
  if (x < 100_000) return `$${Math.round(x).toLocaleString('en-US')}`
  return `$${x < 1e6 ? Math.round(x / 1000) + 'K' : (x / 1e6).toFixed(x < 1e7 ? 2 : 1) + 'M'}`
}
export function duration(s: number): string {
  if (s > 86_000 && s < 86_400) return 'just under 24 h'
  if (s >= 86_400) return `${Number((s / 3600).toFixed(0))} h`
  if (s >= 3600) return `${Number((s / 3600).toFixed(1))} h`
  if (s >= 100) return `${Number((s / 60).toFixed(1))} min`
  return `${Number(s.toPrecision(s >= 10 ? 3 : 2))} s`
}
export function percent(x: number): string { return `${Number((x * 100).toFixed(1))}%` }
export function compact(x: number): string {
  if (x >= 1e6) return `${Number((x / 1e6).toPrecision(3))}M`
  if (x >= 1e4) return `${Number((x / 1e3).toPrecision(3))}K`
  return Number(x.toPrecision(4)).toLocaleString('en-US')
}
export function show(field: Field, value: number): string {
  switch (field.unit) {
    case 'usd': return value === 0 ? '$0' : `$${value < 1000 ? Number(value.toPrecision(3)) : Math.round(value).toLocaleString('en-US')}`
    case 'share': return percent(value)
    case 'seconds': return value === 0 ? '0 s' : duration(value)
    case 'hours': return `${value} h`
    default: return compact(value)
  }
}
export const FAILS: Record<Failure, string> = {
  context: 'Does not fit the context window', wait: 'Too slow', accuracy: 'Not accurate enough',
}
