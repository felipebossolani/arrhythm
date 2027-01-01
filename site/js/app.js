// The experience, in three stages: a flat line waiting, the song being drawn, the poster.
import { RATE, clock } from './ink.js'
import { Player } from './player.js'
import { HEIGHT, WIDTH, poster } from './poster.js'
import { Strip } from './strip.js'
import { LANGUAGES, choose, number, recall, speak, store, t } from './words.js'

const $ = id => document.getElementById(id)
const HOME = 'https://felipebossolani.github.io/arrhythm/', SITE = 'felipebossolani.github.io/arrhythm'
const PIECES = ['Sinus Rush', 'Bedside', 'Ward at Night']
const LONGEST = 20 * 60
const calm = matchMedia('(prefers-reduced-motion: reduce)')

const strip = new Strip($('strip'), { still: calm.matches })
const player = new Player()
let lang = choose()
let stage = 'idle'
let flat = 0 // seconds of flat line drawn while waiting
let song = null // { line, beats, facts, remarks }
let own = -1 // which of our pieces is playing, or -1
let fileName = '', scale = 0
let sheet = null // the poster as a file, ready to be saved or shared
let turn = 0 // grows with every new song, so late answers are dropped

// ---------------------------------------------------------------- the engine

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
const waiting = new Map()
let asked = 0
worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w?.no(new Error(data.error)) : w?.yes(data) }
worker.onerror = () => { for (const w of waiting.values()) w.no(new Error('worker')); waiting.clear() }
const ask = (message, give = []) => new Promise((yes, no) => { waiting.set(++asked, { yes, no }); worker.postMessage({ id: asked, ...message }, give) })

// ---------------------------------------------------------------- stages

function show(next, message = '') {
  stage = next
  document.body.dataset.stage = next
  $('live').hidden = next === 'poster'; $('chart').hidden = next !== 'poster'
  $('message').textContent = message
  if (next !== 'poster') { strip.resize(); $('sheet').replaceChildren() }
  labels()
}

function labels() {
  $('toggle').textContent = t(player.playing ? 'pause' : 'play')
  $('scratch').textContent = t(player.scratch ? 'scratchOn' : 'scratchOff')
  $('seek').setAttribute('aria-label', t('position'))
  $('strip').setAttribute('aria-label', t('strip'))
  $('title').placeholder = t('titleHint')
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === lang)
  if (stage !== 'play') { $('rate').textContent = stage === 'read' ? '' : t('speed').split('  ')[0]; $('time').textContent = stage === 'read' ? '' : t('speed').split('  ')[1] }
}

async function examine(get, title) {
  const mine = ++turn
  player.stop(); song = null; sheet = null; scale = 0
  $('title').value = title ?? ''
  player.wake()
  show('read', t('reading'))
  try {
    const { channels, answer } = await get()
    if (mine !== turn) return
    song = answer.song
    player.load(channels, song.line)
    strip.load(song.line, -10)
    $('seek').max = song.facts.length; $('seek').value = 0
    // Browsers may refuse to make sound until the page is touched. Then the pen waits for the play button.
    await Promise.race([player.wake(), new Promise(r => setTimeout(r, 400))])
    if (mine !== turn) return
    if (player.ctx.state === 'running') player.play(0)
    show('play')
    performance.measure?.('arrhythm-analysis', { start: performance.now() - answer.took, duration: answer.took })
  } catch (error) {
    if (mine !== turn) return
    strip.load(new Float32Array(0), flat - 10)
    show('idle', t({ long: 'errorLong', decode: 'errorDecode' }[error.message] ?? 'errorEngine'))
  }
}

/** Length of a file without decoding it, or 0 when the browser cannot tell. */
const peek = file => new Promise(done => {
  const a = new Audio(), url = URL.createObjectURL(file), end = n => { clearTimeout(late); URL.revokeObjectURL(url); done(Number.isFinite(n) ? n : 0) }
  const late = setTimeout(() => end(0), 1500)
  a.preload = 'metadata'; a.onloadedmetadata = () => end(a.duration); a.onerror = () => end(0); a.src = url
})

function open(file) {
  own = -1; fileName = file.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim()
  return examine(async () => {
    if (await peek(file) > LONGEST) throw new Error('long')
    // One fixed rate, so the same file is measured the same way on every sound card.
    const buffer = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await file.arrayBuffer()).catch(() => { throw new Error('decode') })
    if (buffer.duration > LONGEST) throw new Error('long')
    if (!buffer.length) throw new Error('decode')
    const left = buffer.getChannelData(0).slice(), right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1).slice() : null
    return { channels: buffer, answer: await ask({ what: 'song', left, right }, right ? [left.buffer, right.buffer] : [left.buffer]) }
  })
}

function openPiece(which) {
  own = which; fileName = ''
  return examine(async () => { const answer = await ask({ what: 'piece', which }); return { channels: answer.channels, answer } }, PIECES[which])
}

function reset() {
  turn++; player.stop(); song = null; sheet = null; flat = 0
  strip.load(new Float32Array(0), -10); show('idle')
}

// ---------------------------------------------------------------- the pen

/** The rate right now: the usual distance between the last few beats. */
function rateAt(time) {
  const { beats } = song
  let lo = 0, hi = beats.length / 4
  while (lo < hi) { const m = lo + hi >> 1; if (beats[m * 4] <= time) lo = m + 1; else hi = m }
  if (lo < 3 || time - beats[(lo - 1) * 4] > 2.5) return 0
  const gaps = []
  for (let i = Math.max(1, lo - 8); i < lo; i++) gaps.push(beats[i * 4] - beats[i * 4 - 4])
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1], even = gaps.filter(g => Math.abs(g / usual - 1) < 0.2)
  return 60 * even.length / even.reduce((a, b) => a + b, 0)
}

let before = performance.now(), said = 0
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min((now - before) / 1000, 0.1); before = now
  if (stage === 'poster' || document.hidden) return
  if (stage === 'play') {
    const time = player.time()
    strip.draw(time, !player.playing, dt)
    player.scrape(time)
    if (now - said > 200) {
      said = now
      const bpm = Math.round(rateAt(time)), words = song.facts.count ? (bpm ? `${bpm} ${t('bpm')}` : `-- ${t('bpm')}`) : t('noBpm')
      if ($('rate').textContent !== words) $('rate').textContent = words
      $('time').textContent = `${clock(time)} / ${clock(song.facts.length)}`
      if (document.activeElement !== $('seek') || player.playing) $('seek').value = time
    }
    if (player.ended) finish()
  } else {
    // Waiting: the paper runs for a moment, then stops, and ink gathers under the pen.
    const rolling = stage === 'read' || flat < (calm.matches ? 0 : 1.4)
    if (rolling) flat += dt
    strip.draw(flat, !rolling, dt)
  }
}

function finish() {
  if (!song) return
  player.stop()
  print(true)
}

// ---------------------------------------------------------------- the poster

const name = () => $('title').value.trim() || t('unnamed')
function told() {
  const f = song.facts, at = (value, time) => t('at', { value, time: clock(time) })
  const values = { bpm: Math.round(f.bpm), shocks: f.shocks, strays: f.strays, pause: number(f.pause, 1), pauseAt: clock(f.pauseAt), peakAt: clock(f.peakAt) }
  return {
    title: name(),
    facts: [
      [t('factBpm'), f.count ? number(f.bpm, Math.abs(f.bpm - Math.round(f.bpm)) < 0.06 ? 0 : 1) : '—'],
      [t('factPause'), f.pause > 0 ? at(t('seconds', { n: number(f.pause, 2) }), f.pauseAt) : '—'],
      [t('factPeak'), f.peak > 0 ? at(`${number(f.peak, 1)} mm`, f.peakAt) : '—'],
      [t('factBeats'), f.count ? String(f.count) : '—'],
      [t('factLength'), clock(f.length)],
    ],
    remarks: song.remarks.map(r => t(`remarks.${r}`, values)),
    remark: t(`remarks.${song.remarks[0]}`, values),
    strip: t('speed'), home: SITE,
  }
}

const canvasOf = (scale, signed) => {
  const c = Object.assign(document.createElement('canvas'), { width: WIDTH * scale, height: HEIGHT * scale })
  poster(c.getContext('2d', { alpha: false }), scale, song, told(), signed)
  return c
}
const png = canvas => new Promise((yes, no) => canvas.toBlob(b => b ? yes(b) : no(new Error('png')), 'image/png'))

let drawing = 0
async function print(unfold = false) {
  const mine = ++drawing, words = told()
  await Promise.all(['400', '700'].map(w => document.fonts.load(`${w} 20px B612`, words.title)))
  if (mine !== drawing || !song) return
  $('reading').replaceChildren(...words.remarks.map(r => Object.assign(document.createElement('p'), { textContent: r })))
  $('usefile').hidden = !fileName
  $('counting').hidden = !song.facts.count
  for (const b of $('counting').querySelectorAll('button')) b.hidden = scale ? b.dataset.scale !== '0' : b.dataset.scale === '0'
  $('videonote').textContent = t(own >= 0 ? 'videoOwn' : 'videoSilent')
  ways()
  if (stage !== 'poster') { show('poster'); scrollTo(0, 0) }
  const canvas = canvasOf(1, true)
  const image = new Image(); image.alt = t('posterAlt', { title: words.title, facts: words.facts.map(f => f.join(': ')).join('; '), remarks: words.remarks.join(' ') })
  sheet = null; $('save').disabled = $('send').disabled = true
  const opening = unfold && !calm.matches ? fold(canvas) : null
  const blob = await png(canvas)
  if (mine !== drawing) return
  const url = URL.createObjectURL(blob)
  image.src = url
  await image.decode().catch(() => {})
  await opening
  if (mine !== drawing) return URL.revokeObjectURL(url)
  const old = $('sheet').querySelector('img')
  $('sheet').replaceChildren(image)
  if (old) URL.revokeObjectURL(old.src)
  sheet = new File([blob], `${file('arrhythm')}.png`, { type: 'image/png' })
  $('save').disabled = $('send').disabled = false
}

/** Fan-fold paper opening: each panel hangs from the one above it. */
function fold(canvas) {
  const n = 5, panels = []
  for (let i = 0; i < n; i++) {
    const p = document.createElement('div'), c = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT / n }), x = c.getContext('2d')
    x.drawImage(canvas, 0, -i * HEIGHT / n)
    p.className = 'panel'; p.append(c)
    if (i) panels[i - 1].append(p)
    panels.push(p)
  }
  $('sheet').replaceChildren(panels[0])
  const all = panels.map((p, i) => {
    const angle = (i % 2 ? 1 : -1) * (i ? 164 : 82)
    const shade = p.firstChild.animate([{ filter: `brightness(${i % 2 ? 0.72 : 0.9})` }, { filter: 'brightness(1)' }], { duration: 1500, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'both' })
    const swing = p.animate([{ transform: `rotateX(${angle}deg)` }, { transform: 'rotateX(0deg)' }], { duration: 1500, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'both' })
    return Promise.all([shade.finished, swing.finished])
  })
  return Promise.all(all).catch(() => {})
}

const file = fallback => ($('title').value.trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || fallback)
function download(blob, as) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob)
  a.href = url; a.download = as; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// Links carry the rate and the address of this page. Never the title, never the file.
const line = () => song.facts.count ? t('shareText', { bpm: Math.round(song.facts.bpm) }) : t('shareTextNone')
function ways() {
  const link = `${HOME}?lang=${lang}`
  const phone = matchMedia('(pointer: coarse)').matches && !!navigator.share
  $('send').hidden = !phone; $('links').hidden = phone
  $('x').href = `https://x.com/intent/post?${new URLSearchParams({ text: `${line()}\n${link}` })}`
  $('whatsapp').href = `https://wa.me/?${new URLSearchParams({ text: `${line()}\n${link}` })}`
  $('email').href = `mailto:?subject=${encodeURIComponent(t('shareSubject'))}&body=${encodeURIComponent(`${line()}\r\n${link}`)}`
}

async function film() {
  const mine = turn, button = $('video')
  button.disabled = true
  const step = p => { if (mine === turn) button.textContent = t('videoWait', { percent: Math.round(p * 100) }) }
  step(0)
  try {
    const { video } = await import('./video.js')
    const made = await video(song, told(), own >= 0 ? player.buffer : null, step)
    if (mine !== turn) return
    if (!made) throw new Error('video')
    download(made.blob, `${file('arrhythm')}.${made.type}`)
    if (made.type === 'webm') $('videonote').textContent = t('videoWebm')
  } catch { if (mine === turn) $('videonote').textContent = t('videoFailed') } finally { button.disabled = false; button.textContent = t('video') }
}

// ---------------------------------------------------------------- hands

async function toggle() {
  if (stage !== 'play') return
  if (player.playing) player.pause()
  else { await player.wake(); player.play() }
  labels()
}
function seek(to) {
  if (stage !== 'play') return
  const time = Math.min(Math.max(to, 0), song.facts.length - 0.05)
  if (player.playing) player.play(time); else player.offset = time
}

$('choose').onclick = () => $('file').click()
$('file').onchange = e => { const [f] = e.target.files; e.target.value = ''; if (f) open(f) }
for (const b of document.querySelectorAll('[data-piece]')) b.onclick = () => openPiece(Number(b.dataset.piece))
$('toggle').onclick = toggle
$('finish').onclick = finish
$('seek').oninput = e => seek(Number(e.target.value))
$('scratch').onclick = () => { player.scratch = !player.scratch; store('arrhythm-scratch', player.scratch ? '1' : '0'); labels() }
$('usefile').onclick = () => { $('title').value = fileName; print() }
let typing
$('title').oninput = () => { clearTimeout(typing); typing = setTimeout(() => print(), 250) }
for (const b of $('counting').querySelectorAll('button')) b.onclick = async () => {
  const mine = turn; scale = Number(b.dataset.scale)
  const answer = await ask({ what: 'count', scale })
  if (mine === turn) { song = answer.song; print() }
}
$('save').onclick = () => download(sheet, sheet.name)
$('print').onclick = async () => download(await png(canvasOf(3, false)), `${file('arrhythm')}-print.png`)
$('video').onclick = film
$('send').onclick = () => {
  const data = { files: [sheet], text: `${line()}\n${HOME}?lang=${lang}` }
  navigator.share(navigator.canShare?.(data) ? data : { text: line(), url: `${HOME}?lang=${lang}` }).catch(() => {})
}
$('again').onclick = () => {
  player.wake(); player.load(player.buffer, song.line); strip.load(song.line, -10)
  show('play'); player.play(0); labels()
}
$('another').onclick = reset
for (const b of document.querySelectorAll('[data-lang]')) b.onclick = async () => {
  lang = b.dataset.lang; store('arrhythm-lang', lang)
  const u = new URL(location); if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); history.replaceState(null, '', u) }
  await speak(lang); labels()
  if (stage === 'poster') print()
}

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || stage !== 'play' || e.target.closest?.('button, a, input[type=text]')) return
  if (e.key === ' ') { e.preventDefault(); toggle() }
  if (e.target === $('seek')) return
  if (e.key === 'ArrowRight') seek(player.time() + 5)
  if (e.key === 'ArrowLeft') seek(player.time() - 5)
})

const carries = e => e.dataTransfer?.types?.includes('Files')
let depth = 0
addEventListener('dragenter', e => { if (carries(e)) { depth++; document.body.classList.add('over'); if (stage === 'idle') $('message').textContent = t('drop') } })
addEventListener('dragleave', e => { if (carries(e) && --depth <= 0) { depth = 0; document.body.classList.remove('over'); if (stage === 'idle') $('message').textContent = '' } })
addEventListener('dragover', e => { if (carries(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } })
addEventListener('drop', e => { if (!carries(e)) return; e.preventDefault(); depth = 0; document.body.classList.remove('over'); const [f] = e.dataTransfer.files; if (f) open(f) })

new ResizeObserver(() => strip.resize()).observe($('strip'))
calm.addEventListener('change', () => { strip.still = calm.matches; strip.wipe(strip.last) })
player.scratch = recall('arrhythm-scratch') !== '0'

if (!LANGUAGES.includes(lang)) lang = 'en'
await speak(lang)
strip.load(new Float32Array(0), -10)
show('idle')
requestAnimationFrame(frame)
document.body.dataset.ready = ''

// For tests, screenshots and the launch video.
window.arrhythm = { openPiece, open, finish, player, strip, told, get song() { return song }, get stage() { return stage }, RATE }
