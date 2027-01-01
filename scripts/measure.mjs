// The published numbers: node scripts/measure.mjs (needs ffmpeg and a screen or xvfb; HEADLESS=1 to go without)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'
import { RATE, loadEngine } from '../site/js/engine.js'
import { serve } from './serve.mjs'

// Four minutes of our own drum and bass, as an MP3 like the ones people have.
const [l, r] = (await loadEngine(fs.readFileSync(new URL('../site/arrhythm.wasm', import.meta.url)))).piece(0)
const n = 240 * RATE, raw = new Float32Array(n * 2)
for (let i = 0; i < n; i++) { raw[i * 2] = l[i % l.length]; raw[i * 2 + 1] = r[i % r.length] }
const mp3 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'arrhythm-')), 'four-minutes.mp3')
execFileSync('ffmpeg', ['-v', 'error', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-', '-b:a', '256k', mp3], { input: Buffer.from(raw.buffer), maxBuffer: 2 ** 30 })

const s = await serve(), browser = await chromium.launch({ headless: !!process.env.HEADLESS, args: ['--autoplay-policy=no-user-gesture-required'] })
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1]
for (const [name, slow, options] of [['desktop', 1, { viewport: { width: 1280, height: 720 } }], ['phone screen, processor slowed 4 times', 4, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }]]) {
  const all = [], engine = []
  for (let i = 0; i < (slow === 1 ? 3 : 1); i++) {
    const page = await (await browser.newContext(options)).newPage()
    if (slow > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slow })
    await page.goto(s.url); await page.waitForSelector('[data-ready]', { state: 'attached' })
    await page.evaluate(() => { document.getElementById('file').addEventListener('change', () => { window.t0 = performance.now(); const wait = () => document.body.dataset.stage === 'play' ? window.t1 = performance.now() : requestAnimationFrame(wait); wait() }, { capture: true }) })
    await page.setInputFiles('#file', mp3); await page.waitForFunction(() => window.t1, null, { timeout: 60000 })
    all.push(await page.evaluate(() => window.t1 - window.t0)); engine.push(await page.evaluate(() => performance.getEntriesByName('arrhythm-analysis')[0].duration))
    if (i) { await page.close(); continue }
    const play = await page.evaluate(() => new Promise(done => {
      const { player } = window.arrhythm; player.play(12); const at = [], heard = []
      const step = now => { at.push(now); heard.push([performance.now(), player.time() * 1000]); if (at.length < 480) requestAnimationFrame(step); else done({ at, heard, state: player.ctx.state, late: player.ctx.outputLatency * 1000 }) }
      setTimeout(() => requestAnimationFrame(step), 500)
    }))
    const gaps = play.at.slice(1).map((t, j) => t - play.at[j]).sort((a, b) => a - b)
    const shift = median(play.heard.map(([p, t]) => t - p)), drift = play.heard.map(([p, t]) => Math.abs(t - p - shift)).sort((a, b) => a - b)
    console.log(`${name}: sound ${play.state}, frame ${median(gaps).toFixed(1)} ms, 99th percentile ${gaps[Math.floor(gaps.length * 0.99)].toFixed(1)} ms; clock wobble 99th percentile ${drift[Math.floor(drift.length * 0.99)].toFixed(1)} ms, reported output latency ${play.late.toFixed(1)} ms`)
    await page.close()
  }
  console.log(`${name}: 4-minute MP3, file to first stroke ${median(all).toFixed(0)} ms, of which the engine ${median(engine).toFixed(0)} ms`)
}
await browser.close(); s.close()
