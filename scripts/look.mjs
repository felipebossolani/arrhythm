// Screenshots of every stage on a desktop and a phone: node scripts/look.mjs <folder> [lang]
import path from 'node:path'
import { chromium } from 'playwright'
import { serve } from './serve.mjs'
const out = process.argv[2], lang = process.argv[3] ?? 'en'
const s = await serve(), browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const only = process.argv[4]?.split(',')
const DEVICES = [['desk', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }]]
async function look(name, options, piece, at) {
  const page = await (await browser.newContext(options)).newPage()
  page.on('pageerror', e => console.log(name, 'error', e.message)); page.on('console', m => { if (m.type() === 'error') console.log(name, m.text()) })
  const shot = (n, fullPage = false) => page.screenshot({ path: path.join(out, `${name}-${n}.png`), fullPage })
  await page.goto(`${s.url}?lang=${lang}`); await page.waitForSelector('[data-ready]', { state: 'attached' })
  if (piece === 0) { await page.waitForTimeout(2600); await shot('idle') }
  await page.click(`[data-piece="${piece}"]`)
  await page.waitForFunction(() => window.arrhythm.stage === 'play')
  await page.evaluate(t => window.arrhythm.player.play(t), at)
  await page.waitForTimeout(1600); await shot(`play${piece}`)
  await page.click('#finish')
  if (piece === 0) { await page.waitForTimeout(500); await shot('fold') }
  await page.waitForSelector('#sheet img'); await page.waitForTimeout(200)
  await shot(`poster${piece}`, true)
  if (name === 'desk') { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#save')]); await d.saveAs(path.join(out, `sheet${piece}.png`)) }
}
await Promise.all(DEVICES.filter(([n]) => !only || only.includes(n)).flatMap(([n, o]) => [[0, 11.0], [1, 33.6], [2, 14]].map(([p, at]) => look(n, o, p, at))))
await browser.close(); s.close()
