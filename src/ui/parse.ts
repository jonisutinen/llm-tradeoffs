import { clampField, type Field } from '../engine'

/** Reads what people type: 20k, 1.5M, 95%, $2, 24 h, 2 min. Returns null when it is not a number. */
export function parseInput(field: Field, text: string): number | null {
  const m = /^\s*\$?\s*(\d[\d,\s]*(?:\.\d+)?|\.\d+)\s*([a-z%]*)\s*$/i.exec(text)
  if (!m) return null
  let value = Number(m[1].replace(/[,\s]/g, ''))
  const suffix = m[2]
  if (field.unit === 'seconds') {
    if (/^(m|min|minutes?)$/i.test(suffix)) value *= 60
    else if (/^(h|hours?)$/i.test(suffix)) value *= 3600
    else if (suffix && !/^(s|sec|seconds?)$/i.test(suffix)) return null
  } else if (field.unit === 'share') {
    if (suffix && suffix !== '%') return null
    if (suffix === '%' || value > 1) value /= 100
  } else if (/^k$/i.test(suffix)) value *= 1e3
  else if (/^m$/i.test(suffix)) value *= 1e6
  else if (suffix && !(field.unit === 'hours' && /^h$/i.test(suffix))) return null
  if (field.unit === 'count' || field.unit === 'tokens') value = Math.round(value)
  return Number.isFinite(value) ? clampField(field, value) : null
}
