import raw from '../data/prices.json'

export type Speed = 'moderate' | 'fast' | 'fastest'
export interface CacheWrite { minutes: number; price: number }
/** Prices for prompts up to `upTo` tokens (the whole request moves to the next tier above it). */
export interface Tier { upTo: number | null; input: number; output: number; cacheRead: number; writes: CacheWrite[] }
export interface Source { title: string; url: string; checkedOn: string }
export interface Model {
  id: string; name: string; vendor: string; speed: Speed
  context: number; minCache: number; toolOverhead: number
  source: string; limitsSource: string; cacheSource: string; note?: string
  tiers: Tier[]
  scheduled?: { effective: string; writes: CacheWrite[]; source: string }[]
}
export interface Catalog {
  checkedOn: string; staleAfterDays: number; batchMultiplier: number
  sources: Record<string, Source>
  embedding: { id: string; price: number; source: string }
  models: Model[]
  byId: Record<string, Model>
}

/** Prices in force on a given day: announced changes apply themselves on their effective date. */
export function catalogOn(isoDate: string): Catalog {
  const data = raw as unknown as Omit<Catalog, 'byId'>
  const models = data.models.map((model) => {
    const due = (model.scheduled ?? []).filter((change) => change.effective <= isoDate)
    if (due.length === 0) return model
    const writes = due[due.length - 1].writes
    return { ...model, tiers: model.tiers.map((tier) => ({ ...tier, writes })) }
  })
  return { ...data, models, byId: Object.fromEntries(models.map((m) => [m.id, m])) }
}

export function tierFor(model: Model, promptTokens: number): Tier {
  for (const tier of model.tiers) if (tier.upTo === null || promptTokens <= tier.upTo) return tier
  return model.tiers[model.tiers.length - 1]
}

export function priceAgeDays(checkedOn: string, today: string): number {
  return Math.round((Date.parse(today) - Date.parse(checkedOn)) / 86_400_000)
}
