import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const verdict = (page: Page) => page.locator('.verdict h2')
const set = async (page: Page, name: string, value: string) => {
  const field = page.getByLabel(`${name}, exact value`)
  await field.click(); await field.fill(value); await field.press('Enter')
}
test.beforeEach(async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('/')
  await expect(verdict(page)).toHaveText('Cheap model first')
  ;(page as Page & { errors: string[] }).errors = errors
})
test.afterEach(async ({ page }) => { expect((page as Page & { errors: string[] }).errors).toEqual([]) })

test('changing the workload changes the winner and says so', async ({ page }) => {
  await set(page, 'Document size', '1.5M')
  await expect(verdict(page)).toHaveText('Retrieval (RAG)')
  await expect(page.locator('.flip')).toHaveText('Retrieval (RAG) just took over from Cheap model first.')
  await expect(page.locator('.row', { hasText: 'Long context' }).locator('.fail')).toContainText('Does not fit the context window')
})

test('the map shows the winner under the marker, and arrow keys carry it across a border', async ({ page }) => {
  const marker = page.locator('.marker')
  await expect(marker).toHaveAttribute('data-arch', 'routing')
  await marker.focus()
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowUp')
  await expect(marker).toHaveAttribute('data-arch', 'rag')
  await expect(verdict(page)).toHaveText('Retrieval (RAG)')
})

test('dragging the marker crosses a border', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'mouse')
  const box = (await page.locator('.map-box').boundingBox())!, dot = (await page.locator('.marker').boundingBox())!
  await page.mouse.move(dot.x + 24, dot.y + 24); await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.8, { steps: 12 }); await page.mouse.up()
  await expect(verdict(page)).toHaveText('Cached context')
})

test('borders on the map move when something off the map changes', async ({ page }) => {
  await page.waitForTimeout(2000)
  const pixels = () => page.locator('.map canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL())
  const before = await pixels()
  await page.locator('#updates-range').fill('900')
  await page.waitForTimeout(500)
  expect(await pixels()).not.toBe(before)
})

test('play growth walks through the take-overs and can be undone', async ({ page }) => {
  await page.getByRole('button', { name: 'Play growth' }).click()
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
  await expect(page.getByText(/You start with Cached context\. At .* Cheap model first takes over\. At .* Retrieval \(RAG\) takes over\./)).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Back to my workload' }).click()
  await expect(page.getByLabel('Requests a month, exact value')).toHaveValue('20K')
})

test('with reduced motion growth shows its result at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Play growth' }).click()
  await expect(page.getByText(/You start with/)).toBeVisible({ timeout: 1000 })
})

test('every number opens its calculation, and the parts add up', async ({ page }) => {
  const rows = page.locator('.row:not(.head)')
  await expect(rows).toHaveCount(6)
  for (let i = 0; i < 6; i++) {
    await rows.nth(i).locator('.cost .number').click()
    const dialog = page.getByRole('dialog')
    const money = (s: string) => Number(s.replace(/[$,]/g, ''))
    const total = money((await dialog.locator('#work-cost h3 strong').textContent())!)
    const parts = (await dialog.locator('.work-head strong').allTextContents()).map(money).reduce((a, b) => a + b, 0)
    expect(Math.abs(parts - total)).toBeLessThan(Math.max(2, total * 0.002))
    await expect(dialog.getByRole('link', { name: /read 2026-/ }).first()).toHaveAttribute('href', /^https:\/\//)
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()
  }
})

test('a link reopens the same scenario somewhere else', async ({ page, browser }) => {
  await set(page, 'Requests a month', '1500')
  await expect(verdict(page)).toHaveText('Cached context')
  await expect.poll(() => page.url()).toContain('requests=1500')
  const other = await (await browser.newContext({ serviceWorkers: 'block' })).newPage()
  await other.goto(page.url())
  await expect(verdict(other)).toHaveText('Cached context')
  await expect(other.locator('.figures')).toHaveText((await page.locator('.figures').textContent())!)
  await other.context().close()
})

test('a link made with older prices says so', async ({ page }) => {
  await page.goto('/#v=1&priced=2026-01-01&requests=5000&main=nonsense')
  await expect(page.getByText('This link was made with prices from 2026-01-01.')).toBeVisible()
  await expect(page.getByText(/could not be read \(main\)/)).toBeVisible()
})

test('old prices are flagged', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-01'))
  await page.reload()
  await expect(page.getByText(/Prices were last checked 69 days ago/)).toBeVisible()
})

test('the decision record downloads as markdown', async ({ page }) => {
  await page.locator('.top select').selectOption('receipts')
  await expect(verdict(page)).toHaveText('Cached context')
  await expect(page.locator('.record')).toContainText('Use cached context')
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()])
  const text = await readFile(await file.path(), 'utf8')
  expect(file.suggestedFilename()).toMatch(/^adr-\d{4}-\d\d-\d\d-llm-architecture\.md$/)
  expect(text).toContain('# ADR: Use cached context'); expect(text).toContain('## Revisit when'); expect(text).toMatch(/#v=1&priced=/)
})

test('typing nonsense explains what to type and keeps the value', async ({ page }) => {
  const field = page.getByLabel('Requests a month, exact value')
  await field.click(); await field.fill('lots'); await field.press('Enter')
  await expect(page.getByText('Type a number, for example 20K or 1.5M.')).toBeVisible()
  await field.blur()
  await expect(field).toHaveValue('20K')
})

test('numbers never leave the browser', async ({ page }) => {
  const seen: string[] = []
  page.on('request', (r) => seen.push(r.url()))
  await set(page, 'Requests a month', '1234')
  await page.waitForTimeout(500)
  await page.reload()
  expect(seen.filter((u) => u.includes('1230') || u.includes('1234'))).toEqual([])
  expect(seen.every((u) => u.startsWith('http://127.0.0.1') || u.startsWith('blob:') || u.startsWith('data:'))).toBe(true)
})

for (const scheme of ['light', 'dark'] as const) test(`accessible in ${scheme}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
  for (const id of ['manual', 'receipts', 'contracts', 'code']) {
    await page.locator('.top select').selectOption(id)
    await page.locator('details').evaluateAll((all) => all.forEach((d) => { (d as HTMLDetailsElement).open = true }))
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
    expect(violations.map((v) => `${id}: ${v.id} ${v.nodes.map((n) => n.target).slice(0, 3).join(' ')}`)).toEqual([])
  }
  await page.locator('.row .number').first().click()
  expect((await new AxeBuilder({ page }).include('dialog').analyze()).violations.map((v) => v.id)).toEqual([])
})

test('a value field does not take focus back after it has been left', async ({ page }) => {
  // Focus and leave within one frame: the delayed select() must not pull focus back.
  const stayed = await page.evaluate(async () => {
    const field = document.querySelector<HTMLInputElement>('input.control-value')!, next = document.querySelector<HTMLInputElement>('input[type=range]')!
    field.focus(); next.focus()
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    return document.activeElement === next
  })
  expect(stayed).toBe(true)
})

test('no sideways scrolling at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  for (const id of ['manual', 'contracts', 'code']) {
    await page.locator('.top select').selectOption(id)
    // The charts take a frame to follow the new viewport width, so poll.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
})
