// Compares src/data/prices.json with the vendors' own pages. Reads public pages, changes nothing.
//   npm run prices:check            exit 0: all prices match and are fresh; 1: something to fix
//   node scripts/price-watch.mjs --from <folder>   read saved copies instead of the network
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const PAGES = {
  anthropic: 'https://platform.claude.com/docs/en/about-claude/pricing.md',
  openai: 'https://developers.openai.com/api/docs/pricing.md',
  google: 'https://ai.google.dev/gemini-api/docs/pricing.md.txt',
}
const money = (cell) => { const m = /\$([\d.]+)/.exec(cell ?? ''); return m ? Number(m[1]) : null }
const cells = (line) => line.split('|').slice(1, -1).map((c) => c.trim())
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

/** Each reader returns the tiers of one model as rows of [input, output, cacheRead, write, longer write]. */
export const read = {
  Anthropic(page, model) {
    const section = page.slice(page.indexOf('## Model pricing'), page.indexOf('## Cloud platform pricing'))
    return section.split('\n').filter((l) => new RegExp(`^\\| ${model.name.replaceAll('.', '\\.')}( \\(for prompts| \\|)`).test(l)).map(cells)
      .map((c) => [money(c[1]), money(c[5]), money(c[4]), money(c[2]), money(c[3])])
  },
  OpenAI(page, model) {
    const row = page.slice(page.indexOf('### Standard pricing data')).split('\n').find((l) => l.startsWith(`| ${model.id} |`))
    if (!row) return []
    const c = cells(row).map(money)
    return [[c[1], c[2], c[3], c[4], c[5]], [c[6], c[7], c[8], c[9], c[10]]]
  },
  Google(page, model) {
    const start = page.indexOf(`{#${model.id}}`)
    if (start < 0) return []
    const text = plain(page.slice(start, start + 20_000)), standard = text.slice(text.indexOf('Standard'), text.indexOf('Batch', text.indexOf('Standard')))
    // Paid price is the last dollar amount before the next label.
    const paid = (from, to) => { const all = [...standard.slice(standard.indexOf(from), standard.indexOf(to)).matchAll(/\$([\d.]+)/g)]; return all.length ? Number(all.at(-1)[1]) : null }
    return [[paid('Input price', 'Output price'), paid('Output price', 'Context caching'), paid('Context caching', 'Implicit caching')]]
  },
}

export function compare(data, pages, today) {
  const problems = [], embedding = pages.openai.split('\n').find((l) => l.includes(`| ${data.embedding.id} |`))
  for (const model of data.models) {
    const found = read[model.vendor](pages[model.vendor.toLowerCase()], model)
    if (found.length !== model.tiers.length || found.some((r) => r.slice(0, 3).includes(null))) { problems.push(`${model.name}: not found on the page as expected. The page or the model list changed.`); continue }
    model.tiers.forEach((tier, i) => {
      const ours = [tier.input, tier.output, tier.cacheRead, tier.writes[0]?.price, tier.writes[1]?.price]
      const names = ['input', 'output', 'cache read', 'cache write', 'longer cache write']
      found[i].forEach((theirs, k) => { if (Math.abs(theirs - ours[k]) > 1e-9) problems.push(`${model.name}, tier ${i + 1}, ${names[k]}: we have $${ours[k]}, the page says $${theirs}`) })
    })
    for (const change of model.scheduled ?? []) if (change.effective <= today) problems.push(`${model.name}: the change announced for ${change.effective} is now in force. Fold it into the prices.`)
  }
  if (money(embedding) !== data.embedding.price) problems.push(`${data.embedding.id}: we have $${data.embedding.price}, the page says $${money(embedding)}`)
  for (const [id, source] of Object.entries(data.sources)) {
    const age = Math.round((Date.parse(today) - Date.parse(source.checkedOn)) / 86_400_000)
    if (age > data.staleAfterDays) problems.push(`${id}: last checked ${age} days ago (${source.checkedOn})`)
  }
  return problems
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = JSON.parse(await readFile(new URL('../src/data/prices.json', import.meta.url), 'utf8'))
  const from = process.argv.includes('--from') ? process.argv[process.argv.indexOf('--from') + 1] : null, pages = {}
  for (const [name, url] of Object.entries(PAGES)) {
    if (from) { pages[name] = await readFile(join(from, `${name}.md`), 'utf8'); continue }
    const res = await fetch(url, { headers: { 'user-agent': 'llm-tradeoffs-price-check' }, signal: AbortSignal.timeout(30_000) })
    if (!res.ok) { console.error(`${name}: ${url} answered ${res.status}`); process.exit(1) }
    pages[name] = await res.text()
  }
  const problems = compare(data, pages, new Date().toISOString().slice(0, 10))
  if (problems.length) { console.error(`${problems.length} to fix:\n- ${problems.join('\n- ')}`); process.exit(1) }
  console.log(`All ${data.models.length} models match the vendors' pages.`)
}
