// Screenshots for reviewing the design: node scripts/shots.mjs <folder> (needs `npm run build`)
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
const out = process.argv[2] ?? 'naytto', port = 4311
const server = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((ok) => server.stdout.once('data', ok))
const browser = await chromium.launch()
try {
  for (const [name, viewport, scale] of [['desktop', { width: 1440, height: 900 }, 1], ['mobile', { width: 390, height: 844 }, 2]]) for (const colorScheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport, colorScheme, deviceScaleFactor: scale, hasTouch: name === 'mobile', isMobile: name === 'mobile' })
    page.on('console', (m) => m.type() === 'error' && console.log(name, m.text())); page.on('pageerror', (e) => console.log(name, e.message))
    await page.goto(`http://127.0.0.1:${port}/`); await page.waitForTimeout(2200)
    await page.screenshot({ path: `${out}/${name}-${colorScheme}.png` })
    await page.screenshot({ path: `${out}/${name}-${colorScheme}-full.png`, fullPage: true })
    await page.locator('.row .number').first().click(); await page.waitForTimeout(400)
    await page.screenshot({ path: `${out}/${name}-${colorScheme}-worked.png` })
    await page.close()
  }
} finally { await browser.close(); server.kill() }
