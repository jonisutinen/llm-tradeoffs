// Records the demo film, the share image and the app icons: node scripts/film.mjs (needs `npm run build`)
// Frames are captured from a real run in the browser; ffmpeg turns them into an mp4 that iPhones play.
import { chromium, devices } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'
import { mkdir, readFile, rename } from 'node:fs/promises'
const root = new URL('..', import.meta.url).pathname, port = 4313, url = `http://127.0.0.1:${port}/`
await mkdir(root + 'naytto', { recursive: true })
const server = spawn(process.execPath, [root + 'scripts/serve.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((ok) => server.stdout.once('data', ok))
const browser = await chromium.launch()

async function slide(page, id, to, ms) {
  await page.locator(id).evaluate((el, [to, ms]) => new Promise((done) => {
    const from = Number(el.value), start = performance.now(), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    const tick = (now) => {
      const t = Math.min(1, (now - start) / ms), e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2
      set.call(el, Math.round(from + (to - from) * e)); el.dispatchEvent(new Event('input', { bubbles: true }))
      t < 1 ? requestAnimationFrame(tick) : done()
    }
    requestAnimationFrame(tick)
  }), [to, ms])
}
async function film(name, options, size) {
  const context = await browser.newContext({ ...options, recordVideo: { dir: root + 'test-results/film', size } }), page = await context.newPage()
  await page.goto(url); await page.waitForTimeout(2300)
  await page.getByRole('button', { name: 'Play growth' }).click(); await page.waitForTimeout(8900)
  await page.getByRole('button', { name: 'Back to my workload' }).click(); await page.waitForTimeout(500)
  await slide(page, '#updates-range', 800, 2200); await page.waitForTimeout(400)
  await slide(page, '#minAccuracy-range', 860, 1500); await page.waitForTimeout(700)
  await page.locator('.figures button').first().click(); await page.waitForTimeout(1900)
  await context.close()
  const webm = await page.video().path()
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart', `${root}naytto/${name}.mp4`])
  } catch { await rename(webm, `${root}naytto/${name}.webm`); console.log(`${name}: no ffmpeg, kept webm`) }
}
await film('growth-desktop', { viewport: { width: 1280, height: 800 } }, { width: 1280, height: 800 })
const { defaultBrowserType, ...phone } = devices['iPhone 14']
await film('growth-iphone', { ...phone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' }, { width: 390, height: 844 })

const og = await browser.newPage({ viewport: { width: 1200, height: 750 }, reducedMotion: 'reduce' })
await og.goto(url); await og.getByRole('button', { name: 'Play growth' }).click(); await og.waitForTimeout(500)
await og.evaluate(() => scrollTo(0, 0)); await og.screenshot({ path: root + 'public/og.png', clip: { x: 0, y: 0, width: 1200, height: 630 } })
const icon = await readFile(root + 'public/icon.svg', 'utf8')
for (const [file, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${icon}`); await page.screenshot({ path: `${root}public/${file}.png` })
}
// Frame pacing while a slider moves the borders, with the processor slowed four times to resemble a phone.
const page = await browser.newPage({ ...phone, viewport: { width: 390, height: 844 } })
await page.goto(url); await page.waitForTimeout(2300)
const cdp = await page.context().newCDPSession(page)
for (const rate of [1, 4]) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  await page.evaluate(() => { window.frames = []; let last = performance.now(); (function f(now) { window.frames.push(now - last); last = now; window.go = requestAnimationFrame(f) })(last) })
  await slide(page, '#updates-range', rate === 1 ? 800 : 200, 2500)
  const f = await page.evaluate(() => { cancelAnimationFrame(window.go); return window.frames.slice(3).sort((a, b) => a - b) })
  console.log(`cpu /${rate}: median ${f[f.length >> 1].toFixed(1)} ms, p95 ${f[Math.floor(f.length * 0.95)].toFixed(1)} ms, ${f.length} frames`)
}
await browser.close(); server.kill()
