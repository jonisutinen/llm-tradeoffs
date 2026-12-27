import { FIELD, FIELDS, clampField, type Params } from './params'
import type { Catalog } from './prices'
import { DEFAULT } from './scenarios'

/** Field names are written out in full, so a link stays readable and survives reordering. */
export function encode(params: Params, pricedOn: string): string {
  const q = new URLSearchParams()
  q.set('v', '1')
  q.set('priced', pricedOn)
  q.set('main', params.main)
  q.set('cheap', params.cheap)
  q.set('ownDocs', String(params.ownDocs))
  for (const field of FIELDS) q.set(field.key, String(params[field.key]))
  return q.toString()
}

export interface Decoded { params: Params; pricedOn: string | null; ignored: string[] }

/** Anyone can edit a link: unknown keys, models and out-of-range numbers never reach the engine. */
export function decode(text: string, catalog: Catalog): Decoded | null {
  const q = new URLSearchParams(text.replace(/^#/, ''))
  if (q.get('v') !== '1') return null
  const params: Params = { ...DEFAULT.params }
  const ignored: string[] = []
  for (const role of ['main', 'cheap'] as const) {
    const id = q.get(role)
    if (id === null) continue
    if (Object.hasOwn(catalog.byId, id)) params[role] = id
    else ignored.push(role)
  }
  if (q.get('ownDocs') === '1') params.ownDocs = 1
  else if (q.get('ownDocs') === '0') params.ownDocs = 0
  for (const field of FIELDS) {
    const text = q.get(field.key)
    if (text === null) continue
    const value = text.trim() === '' ? NaN : Number(text)
    if (!Number.isFinite(value)) { ignored.push(field.key); continue }
    const whole = field.step === 1 || field.unit === 'count'
    params[field.key] = clampField(FIELD[field.key], whole ? Math.round(value) : value)
  }
  const priced = q.get('priced')
  return { params, pricedOn: priced && /^\d{4}-\d{2}-\d{2}$/.test(priced) ? priced : null, ignored }
}
