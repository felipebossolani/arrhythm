// Pictures and film for the README, the link card and the launch, all drawn by the site's own code.
// node scripts/media.mjs card | shots <lang> | gif <lang> | video [stills]
// Needs ffmpeg and a built dist/.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { RATE, loadEngine } from '../site/js/engine.js'
import { serve } from './serve.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'docs/media')
fs.mkdirSync(out, { recursive: true })
const [what, arg = 'en'] = process.argv.slice(2), lang = what === 'video' || what === 'card' ? 'en' : arg
const FROM = 10.2 // the drop comes 1.2 s later
const s = await serve(), browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: what === 'shots' ? 1.5 : 1 })).newPage()
page.on('pageerror', e => console.log('page error', e.message))

async function patient(which, finish = true) {
  await page.goto(`${s.url}?lang=${lang}`); await page.waitForSelector('[data-ready]', { state: 'attached' })
  await page.click(`[data-piece="${which}"]`); await page.waitForFunction(() => window.arrhythm.stage === 'play')
  if (finish) { await page.click('#finish'); await page.waitForSelector('#sheet img') }
}

/** Put a film on the page: window.shot(t) returns the frame at second t as a JPEG. */
const stage = (W, H, from, card) => page.evaluate(async ({ W, H, from, card }) => {
  const { Strip } = await import('/arrhythm/js/strip.js'), { poster, WIDTH, HEIGHT } = await import('/arrhythm/js/poster.js'), { INK, RED } = await import('/arrhythm/js/ink.js')
  const { song, told } = window.arrhythm, words = told(), text = await (await fetch(`/arrhythm/i18n/${document.documentElement.lang}.json`)).json()
  const k = H / 1080, canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), c = canvas.getContext('2d', { alpha: false })
  const strip = new Strip(document.createElement('canvas'), { width: W, height: Math.round(660 * k) }); strip.load(song.line, 0)
  const ps = 980 * k / HEIGHT, sheet = Object.assign(document.createElement('canvas'), { width: Math.round(WIDTH * ps), height: Math.round(HEIGHT * ps) })
  poster(sheet.getContext('2d', { alpha: false }), ps, song, words, true)
  const say = (t, x, y, size, { bold = false, colour = INK, alpha = 1, align = 'left' } = {}) => { c.globalAlpha = alpha; c.font = `${bold ? 700 : 400} ${size * k}px B612, sans-serif`; c.fillStyle = colour; c.textAlign = align; c.fillText(t, x, y); c.globalAlpha = 1 }
  const wrap = (t, size, width) => { c.font = `700 ${size * k}px B612, sans-serif`; const lines = ['']; for (const w of t.split(' ')) { const n = `${lines.at(-1)} ${w}`.trim(); if (c.measureText(n).width > width) lines.push(w); else lines[lines.length - 1] = n } return lines }
  const ease = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x) }
  const TURN = 9, n = 5
  window.shot = async t => {
    c.fillStyle = '#fbf6f2'; c.fillRect(0, 0, W, H)
    const away = ease((t - TURN) / 0.6), side = 96 * k
    if (away < 1) {
      const up = -away * H
      strip.draw(from + t, false, 0); c.drawImage(strip.canvas, 0, up + Math.round((card ? 290 : 220) * k))
      say('Arrhythm', side, up + 150 * k, card ? 110 : 84, { bold: true })
      if (card) say(text.lead, side, up + 232 * k, 46); else {
        say(`${Math.round(song.facts.bpm)} ${text.bpm}`, W - side, up + 150 * k, 52, { align: 'right' })
        say(text.lead, side, up + 982 * k, 44)
      }
    }
    const open = (t - TURN - 0.35) / 1.5
    if (open > 0) {
      const x = 170 * k; let y = 50 * k; const h = sheet.height / n
      for (let i = 0; i < n; i++) {
        const lean = Math.cos((1 - ease(open * 1.5 - i * 0.125)) * Math.PI / 2), high = h * lean
        if (high < 0.5) break
        c.drawImage(sheet, 0, i * h, sheet.width, h, x, y, sheet.width, high)
        c.fillStyle = `rgba(44,11,16,${(1 - lean) * (i % 2 ? 0.3 : 0.14)})`; c.fillRect(x, y, sheet.width, high)
        y += high
      }
      c.fillStyle = 'rgba(44,11,16,.12)'; c.fillRect(x, y, sheet.width, 2 * k)
      const left = x + sheet.width + 110 * k, room = W - left - side, second = ease((t - TURN - 5) / 0.4)
      let ty = 400 * k
      words.remarks.forEach((r, i) => { const a = ease((t - TURN - 1.4 - i * 0.8) / 0.35) * (1 - second), size = i ? 34 : 54; for (const l of wrap(r, size, room)) { say(l, left, ty, size, { bold: !i, colour: i ? INK : RED, alpha: a }); ty += size * 1.35 * k } ty += 26 * k })
      if (second > 0) {
        say('Arrhythm', left, 440 * k, 96, { bold: true, alpha: second })
        wrap(text.local, 36, room).forEach((l, i) => say(l, left, (520 + i * 50) * k, 36, { alpha: second }))
        say(words.home, left, 660 * k, 34, { bold: true, colour: RED, alpha: second })
        say('@felipebossolani', left, 716 * k, 34, { alpha: second })
      }
    }
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.96)), b = new Uint8Array(await blob.arrayBuffer())
    let bin = ''; for (let i = 0; i < b.length; i += 32768) bin += String.fromCharCode(...b.subarray(i, i + 32768))
    return btoa(bin)
  }
}, { W, H, from, card })
const shot = async t => Buffer.from(await page.evaluate(t => window.shot(t), t), 'base64')

function ffmpeg(args) { const p = spawn('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'] }); return { put: b => new Promise(r => p.stdin.write(b, r)), end: () => new Promise((r, no) => { p.on('close', code => code ? no(new Error(`ffmpeg ${code}`)) : r()); p.stdin.end() }) } }

if (what === 'card') {
  await patient(0); await stage(1200, 630, 12.5, true)
  fs.writeFileSync(path.join(root, 'site/card.jpg'), await shot(0.9))
}
if (what === 'shots') {
  const snap = name => page.screenshot({ path: path.join(out, `${name}-${lang}.jpg`), type: 'jpeg', quality: 88 })
  await patient(0, false); await page.evaluate(() => window.arrhythm.player.play(11)); await page.mouse.move(640, 300); await page.waitForFunction(() => window.arrhythm.player.time() > 13.6); await snap('live')
  await patient(1); await page.waitForTimeout(200); await page.setViewportSize({ width: 1280, height: 960 }); await snap('poster')
  await patient(2, false); await page.evaluate(() => window.arrhythm.player.play(18)); await page.mouse.move(640, 300); await page.waitForFunction(() => window.arrhythm.player.time() > 21); await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(200); await snap('quiet')
}
if (what === 'gif') {
  await patient(0); await stage(640, 360, FROM, false)
  const f = ffmpeg(['-f', 'image2pipe', '-framerate', '12', '-c:v', 'mjpeg', '-i', '-', '-filter_complex', '[0]split[a][b];[a]palettegen=max_colors=24:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', path.join(out, `arrhythm-${lang}.gif`)])
  for (let i = 0; i < 12 * 4.5; i++) await f.put(await shot(i / 12))
  for (let i = 0; i < 12 * 4.6; i++) await f.put(await shot(9 + i / 12))
  await f.end()
}
if (what === 'video') {
  await patient(0); await stage(1920, 1080, FROM, false)
  if (process.argv[3] === 'stills') for (const t of [0.5, 1.8, 9.3, 10.1, 12.8, 16]) fs.writeFileSync(path.join(process.argv[4], `still-${t}.jpg`), await shot(t))
  else {
    const SECONDS = 17.5, FPS = 60, wav = path.join(process.argv[3], 'sound.f32')
    const [l, r] = (await loadEngine(fs.readFileSync(path.join(root, 'site/arrhythm.wasm')))).piece(0), n = SECONDS * RATE, pcm = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { const g = Math.min(1, i / 400, (n - i) / RATE / 1.5), j = Math.round(FROM * RATE) + i; pcm[i * 2] = l[j] * g; pcm[i * 2 + 1] = r[j] * g }
    fs.writeFileSync(wav, Buffer.from(pcm.buffer))
    const f = ffmpeg(['-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', wav, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', path.join(out, 'arrhythm.mp4')])
    for (let i = 0; i < SECONDS * FPS; i++) await f.put(await shot(i / FPS))
    await f.end()
  }
}
await browser.close(); s.close()
