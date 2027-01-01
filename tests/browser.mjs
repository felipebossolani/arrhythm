// The whole experience in a real browser: node tests/browser.mjs [chromium|firefox|webkit]
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as playwright from 'playwright'
import { serve } from '../scripts/serve.mjs'

const kind = process.argv[2] ?? 'chromium', base = process.env.SITE // SITE tests a published address instead of dist/
const s = base ? { url: base, close() {} } : await serve()
const browser = await playwright[kind].launch(kind === 'chromium' ? { args: ['--autoplay-policy=no-user-gesture-required'] } : kind === 'firefox' ? { firefoxUserPrefs: { 'media.autoplay.default': 0 } } : {})
const PHONE = { viewport: { width: 360, height: 740 }, hasTouch: true, ...(kind === 'firefox' ? {} : { isMobile: true }) }

/** A WAV file with a beat every `gap` seconds and words no server may ever see. */
function wav(seconds, gap, channels = 2, marker = 'SECRETSONG', rate = 44100) {
  const n = Math.floor(seconds * rate), data = Buffer.alloc(n * channels * 2)
  for (let b = 0.25; gap && b < seconds - 0.3; b += gap) for (let i = 0; i < 0.2 * rate; i++) {
    const v = Math.round(Math.sin(i / rate * 2 * Math.PI * (50 + 100 * Math.exp(-i / rate * 40))) * Math.exp(-i / rate * 12) * 26000), at = Math.round(b * rate) + i
    if (at < n) for (let c = 0; c < channels; c++) data.writeInt16LE(v, (at * channels + c) * 2)
  }
  const note = Buffer.from(marker.padEnd(16)), h = Buffer.alloc(44)
  h.write('RIFF'); h.writeUInt32LE(36 + data.length + 8 + note.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22)
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * channels * 2, 28); h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40)
  const tail = Buffer.alloc(8); tail.write('note'); tail.writeUInt32LE(note.length, 4)
  return Buffer.concat([h, data, tail, note])
}

async function open(query = '', options = {}, before) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 720 }, acceptDownloads: true, ...options })
  context.setDefaultTimeout(20000)
  const page = await context.newPage(), problems = [], asked = []
  page.on('pageerror', e => problems.push(e.message))
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('request', r => asked.push({ url: r.url(), method: r.method(), body: r.postDataBuffer() }))
  if (before) await page.addInitScript(before)
  await page.goto(s.url + query)
  await page.waitForSelector('[data-ready]', { state: 'attached' })
  return { page, problems, asked, close: () => context.close() }
}
const give = (page, buffer, name = 'Artist_-_My Secret Title.wav') => page.setInputFiles('#file', { name, mimeType: 'audio/wav', buffer })
const until = (page, stage) => page.waitForFunction(x => document.body.dataset.stage === x, stage)
const printed = page => page.waitForFunction(() => !document.getElementById('save').disabled && document.querySelector('#sheet img'))
const text = (page, id) => page.evaluate(i => document.getElementById(i).textContent, id)
async function saved(page, button, patience = 60000) {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: patience }), page.click(button)])
  const chunks = []; for await (const c of await d.createReadStream()) chunks.push(c)
  return { name: d.suggestedFilename(), bytes: Buffer.concat(chunks) }
}
const size = b => [b.readUInt32BE(16), b.readUInt32BE(20)]

const checks = {
  async Should_GoFromFileToPoster_And_KeepTheFileHome() {
    const { page, problems, asked, close } = await open()
    await give(page, wav(9, 0.5))
    await until(page, 'play')
    await page.click('#finish'); await printed(page)
    assert.match(await text(page, 'reading'), /^Rate 120/)
    assert.equal(await page.inputValue('#title'), '', 'the file name is not used before asking')
    await page.click('#usefile'); await printed(page)
    assert.equal(await page.inputValue('#title'), 'Artist - My Secret Title')
    const small = await saved(page, '#save'), large = await saved(page, '#print')
    assert.equal(small.name, 'artist-my-secret-title.png')
    assert.deepEqual(size(small.bytes), [1080, 1350]); assert.deepEqual(size(large.bytes), [3240, 4050])
    const links = await page.evaluate(() => [...document.querySelectorAll('#links a')].map(a => decodeURIComponent(a.href)))
    for (const l of links) { assert.doesNotMatch(l, /secret|artist/i); assert.match(l, /120/); assert.match(l, /felipebossolani\.github\.io\/arrhythm/) }
    // Nothing but the site's own files was asked for, and nothing of the song was in the asking.
    const origin = new URL(s.url).origin
    for (const r of asked) {
      assert.ok(r.url.startsWith(origin) || r.url.startsWith('blob:') || r.url.startsWith('data:'), r.url)
      assert.equal(r.method, 'GET'); assert.equal(r.body, null)
      assert.doesNotMatch(decodeURIComponent(r.url), /secret|artist/i)
    }
    assert.deepEqual(problems, [])
    await close()
  },
  async Should_RefuseToSpeakToOthers() {
    const { page, close } = await open()
    const blocked = await page.evaluate(() => fetch('https://example.com/', { method: 'POST', body: 'x' }).then(() => false, () => true))
    assert.ok(blocked, 'the page itself forbids it')
    await close()
  },
  async Should_KeepThePenOnTheBeat() {
    const { page, close } = await open()
    await give(page, wav(8, 0.5)); await until(page, 'play')
    // Each beat was written at a known moment. Find the peak the pen draws for it.
    const errors = await page.evaluate(() => { const { line } = window.arrhythm.song, out = []; for (let b = 0.75; b < 7; b += 0.5) { let top = Math.round((b - 0.1) * 250); for (let i = top; i < (b + 0.1) * 250; i++) if (line[i] > line[top]) top = i; out.push((top / 250 - b) * 1000) } return out })
    assert.ok(Math.max(...errors.map(Math.abs)) < 30, `${errors.map(e => e.toFixed(1))} ms`)
    await close()
  },
  async Should_PauseSeekAndResume_When_KeysArePressed() {
    const { page, problems, close } = await open()
    await page.click('[data-piece="1"]'); await until(page, 'play')
    await page.evaluate(() => document.activeElement.blur())
    // A machine without a sound card cannot start the clock. Then there is nothing to test here.
    if (!await page.evaluate(() => window.arrhythm.player.ctx.state === 'running')) { console.log('skip  ', kind, 'no sound device, the clock never starts'); return close() }
    await page.waitForFunction(() => window.arrhythm.player.time() > 0.2)
    await page.keyboard.press('Space'); assert.equal(await page.evaluate(() => window.arrhythm.player.playing), false)
    const t = await page.evaluate(() => window.arrhythm.player.time())
    await page.keyboard.press('ArrowRight'); assert.ok(Math.abs(await page.evaluate(() => window.arrhythm.player.time()) - t - 5) < 0.1)
    await page.keyboard.press('Space'); assert.equal(await page.evaluate(() => window.arrhythm.player.playing), true)
    assert.deepEqual(problems, [])
    await close()
  },
  async Should_SayItWell_When_TheFileIsWrong() {
    const { page, close } = await open()
    await give(page, Buffer.from('this is not music at all'), 'notes.mp3')
    await page.waitForFunction(() => /cannot read/.test(document.getElementById('message').textContent))
    assert.equal(await page.evaluate(() => document.body.dataset.stage), 'idle')
    await close()
  },
  async Should_RefuseTheFile_When_ItRunsPastTenMinutes() {
    const { page, problems, close } = await open()
    await give(page, wav(601, 0, 1, '', 8000))
    await page.waitForFunction(() => /past 10 minutes/.test(document.getElementById('message').textContent))
    assert.equal(await page.evaluate(() => document.body.dataset.stage), 'idle')
    await give(page, wav(599, 0.5, 1, '', 8000)); await until(page, 'play')
    assert.deepEqual(problems, [])
    await close()
  },
  async Should_TellTheTruth_When_ThereIsLittleToMeasure() {
    for (const [sound, words] of [[wav(0.4, 0), /No sound/], [wav(1, 0.5, 1), /Over before/], [wav(12, 0), /No sound/]]) {
      const { page, problems, close } = await open()
      await give(page, sound)
      await page.waitForFunction(() => ['play', 'poster'].includes(document.body.dataset.stage))
      if (await page.evaluate(() => document.body.dataset.stage) === 'play') await page.click('#finish').catch(() => {})
      await printed(page)
      assert.match(await text(page, 'reading'), words)
      assert.deepEqual(problems, [])
      await close()
    }
  },
  async Should_CountHalf_When_Asked() {
    const { page, close } = await open()
    await give(page, wav(12, 0.5)); await until(page, 'play'); await page.click('#finish'); await printed(page)
    await page.click('[data-scale="1"]')
    await page.waitForFunction(() => /60/.test(document.getElementById('reading').textContent))
    await page.click('[data-scale="0"]')
    await page.waitForFunction(() => /120/.test(document.getElementById('reading').textContent))
    await close()
  },
  async Should_PrintTheSamePoster_When_TheFileIsTheSame() {
    const sheets = []
    for (let i = 0; i < 2; i++) {
      const { page, close } = await open()
      await give(page, wav(9, 0.48)); await until(page, 'play'); await page.click('#finish'); await printed(page)
      sheets.push((await saved(page, '#save')).bytes); await close()
    }
    // Compare what is seen: Firefox may pack the same pixels into different bytes.
    const { page, close } = await open()
    const apart = await page.evaluate(async both => {
      const [a, b] = await Promise.all(both.map(async x => {
        const image = new Image(); image.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(x), c => c.charCodeAt(0))], { type: 'image/png' })); await image.decode()
        const c = document.createElement('canvas'); c.width = image.width; c.height = image.height
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0)
        return g.getImageData(0, 0, c.width, c.height).data
      }))
      let n = Math.abs(a.length - b.length); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++
      return { n, size: a.length }
    }, sheets.map(b => b.toString('base64')))
    assert.deepEqual(apart, { n: 0, size: 1080 * 1350 * 4 })
    await close()
  },
  async Should_MakeASilentVideo_When_TheMusicIsNotOurs() {
    const probe = bytes => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'arrhythm-')), 'v'); fs.writeFileSync(f, bytes); return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f])) }
    for (const [ours, tracks] of [[false, ['video']], [true, ['video', 'audio']]]) {
      const { page, problems, close } = await open()
      if (ours) await page.click('[data-piece="0"]'); else await give(page, wav(14, 0.4))
      await until(page, 'play'); await page.click('#finish'); await printed(page)
      const v = await saved(page, '#video', 240000), p = probe(v.bytes)
      assert.deepEqual(p.streams.map(x => x.codec_type), tracks)
      assert.equal(p.streams[0].width, 1080); assert.equal(p.streams[0].height, 1350)
      if (v.name.endsWith('mp4')) assert.ok(Math.abs(Number(p.format.duration) - 10) < 0.15, p.format.duration)
      assert.deepEqual(problems, [])
      await close()
    }
  },
  async Should_SpeakTheRightLanguage_When_AskedInEveryWay() {
    for (const [query, locale, words] of [['', 'en-US', 'Choose a file'], ['', 'pt-PT', 'Escolher arquivo'], ['', 'es-MX', 'Elegir archivo'], ['', 'fr-FR', 'Choose a file'], ['?lang=es', 'en-US', 'Elegir archivo'], ['?lang=pt-br', 'en-US', 'Escolher arquivo']]) {
      const { page, close } = await open(query, { locale })
      assert.equal(await text(page, 'choose'), words, `${query} ${locale}`)
      await close()
    }
    const { page, close } = await open()
    await page.click('[data-lang="pt-BR"]'); await page.waitForFunction(() => document.documentElement.lang === 'pt-BR')
    await page.reload(); await page.waitForSelector('[data-ready]', { state: 'attached' })
    assert.equal(await text(page, 'choose'), 'Escolher arquivo', 'the choice is remembered')
    assert.equal(await text(page, 'choose') && await page.evaluate(() => document.querySelector('h1').textContent), 'Arrhythm')
    await close()
  },
  async Should_FitTheScreen_When_ItIs360PixelsWide() {
    for (const lang of ['en', 'pt-BR', 'es']) {
      const { page, close } = await open(`?lang=${lang}`, PHONE)
      const wide = () => page.evaluate(() => document.documentElement.scrollWidth)
      assert.ok(await wide() <= 360)
      await page.click('[data-piece="0"]'); await until(page, 'play'); assert.ok(await wide() <= 360)
      await page.click('#finish'); await printed(page); assert.ok(await wide() <= 360)
      await close()
    }
  },
  async Should_StayStill_When_MotionIsReduced() {
    const { page, problems, close } = await open('', { reducedMotion: 'reduce' })
    await page.click('[data-piece="0"]'); await until(page, 'play')
    assert.equal(await page.evaluate(() => window.arrhythm.strip.still), true)
    await page.click('#finish'); await page.waitForTimeout(50)
    assert.equal(await page.evaluate(() => document.querySelectorAll('.panel').length), 0, 'the paper does not unfold')
    await printed(page)
    assert.deepEqual(problems, [])
    await close()
  },
  async Should_ShareThePicture_When_OnAPhone() {
    const { page, close } = await open('', PHONE, () => {
      const real = window.matchMedia.bind(window)
      window.matchMedia = q => q.includes('coarse') ? { matches: true, addEventListener() {} } : real(q)
      navigator.canShare = () => true
      navigator.share = d => { window.shared = { text: d.text, files: d.files?.map(f => [f.name, f.type]) }; return Promise.resolve() }
    })
    await give(page, wav(9, 0.5)); await until(page, 'play'); await page.click('#finish'); await printed(page)
    await page.click('#send')
    const d = await page.evaluate(() => window.shared)
    assert.deepEqual(d.files, [['arrhythm.png', 'image/png']]); assert.match(d.text, /120/)
    await close()
  },
}

let failed = 0
const only = process.argv[3], queue = Object.entries(checks).filter(([n]) => !only || n.includes(only))
await Promise.all(Array.from({ length: 4 }, async () => { for (let c; (c = queue.shift());) { const [name, check] = c; try { await check(); console.log('ok    ', kind, name) } catch (e) { failed++; console.log('not ok', kind, name, '\n   ', String(e.stack).split('\n').slice(0, 9).join('\n    ')) } } }))
await browser.close(); s.close()
process.exit(failed ? 1 : 0)
