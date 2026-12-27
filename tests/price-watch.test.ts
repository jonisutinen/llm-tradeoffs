import { describe, expect, it } from 'vitest'
import data from '../src/data/prices.json'
// @ts-expect-error plain script without types
import { compare } from '../scripts/price-watch.mjs'

type Page = Record<'anthropic' | 'openai' | 'google', string>
const m = (x: number) => `$${x}`
/** Small pages in the vendors' formats, built from our own file, so any edit on one side must show. */
function pages(): Page {
  const of = (v: string) => data.models.filter((x) => x.vendor === v)
  const claude = of('Anthropic').flatMap((x) => x.tiers.map((t, i) => {
    const suffix = x.tiers.length > 1 ? (i ? ' (for prompts over 100,000 tokens)' : ' (for prompts up to 100,000 tokens)') : ''
    return `| ${x.name}${suffix} | ${m(t.input)} / MTok | ${m(t.writes[0].price)} / MTok | ${m(t.writes[1].price)} / MTok | ${m(t.cacheRead)} / MTok<sup>2</sup> | ${m(t.output)} / MTok |`
  }))
  const gpt = of('OpenAI').map((x) => `| ${x.id} | ${x.tiers.flatMap((t) => [t.input, t.output, t.cacheRead, t.writes[0].price, t.writes[1].price]).map(m).join(' | ')} |`)
  const gemini = of('Google').map((x) => `## ${x.name} {#${x.id}}\n<b>Standard</b> Input price Free of charge ${m(x.tiers[0].input)} Output price Free ${m(x.tiers[0].output)} Context caching price Free ${m(x.tiers[0].cacheRead)} Implicit caching only\nBatch Input price $9`)
  return {
    anthropic: ['## Model pricing', ...claude, '## Cloud platform pricing'].join('\n'),
    openai: ['### Standard pricing data', ...gpt, `| Embedding | ${data.embedding.id} | ${m(data.embedding.price)} | - |`].join('\n'),
    google: gemini.join('\n'),
  }
}
const day = data.checkedOn

describe('price watch', () => {
  it('is quiet when everything matches', () => expect(compare(data, pages(), day)).toEqual([]))
  it('reports a changed price on every vendor', () => {
    const p = pages()
    expect(compare(data, { ...p, anthropic: p.anthropic.replace('$10 / MTok |\n', '$12 / MTok |\n') }, day).join()).toContain('output')
    expect(compare(data, { ...p, openai: p.openai.replace('| $8 |', '| $7 |') }, day).join()).toContain('GPT-6.3 Astra')
    expect(compare(data, { ...p, google: p.google.replace('charge $3 ', 'charge $4 ') }, day).join()).toContain('Gemini Neon')
  })
  it('reports a model that disappeared instead of passing silently', () => {
    expect(compare(data, { ...pages(), google: '' }, day)).toHaveLength(data.models.filter((x) => x.vendor === 'Google').length)
  })
  it('reports old check dates and announced changes that have arrived', () => {
    const later = compare(data, pages(), '2027-02-01').join('\n')
    expect(later).toContain('days ago'); expect(later).toContain('now in force')
  })
})
