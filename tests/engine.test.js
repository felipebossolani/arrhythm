// The compiled engine, as the page uses it.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { RATE, loadEngine } from '../site/js/engine.js'

const bytes = fs.readFileSync(new URL('../site/arrhythm.wasm', import.meta.url))
const engine = await loadEngine(bytes)
const songs = [0, 1, 2].map(i => { const sound = engine.piece(i); return { sound, ...engine.examine(engine.listen(...sound)) } })

test('Should_AskNothingOfItsHost', () => {
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), [])
})

test('Should_ReadOurPieces', () => {
  const [rush, bedside, ward] = songs
  assert.ok(Math.abs(rush.facts.bpm - 174) < 0.2); assert.equal(rush.remarks[0], 'drumAndBass'); assert.ok(rush.facts.shocks >= 1)
  assert.ok(Math.abs(bedside.facts.bpm - 66) < 1); assert.equal(bedside.remarks[0], 'ballad'); assert.ok(bedside.facts.pause > 3); assert.ok(bedside.facts.strays >= 1)
  assert.equal(ward.facts.count, 0); assert.equal(ward.facts.bpm, 0); assert.equal(ward.remarks[0], 'noPulse')
})

test('Should_GiveTheSameAnswer_When_AskedTwice', async () => {
  const fresh = await loadEngine(bytes), sound = fresh.piece(0), again = fresh.examine(fresh.listen(...sound))
  assert.deepEqual(sound[0], songs[0].sound[0])
  assert.deepEqual(again.line, songs[0].line)
  assert.deepEqual(again.facts, songs[0].facts)
})

test('Should_DrawDifferentLines_When_SongsDiffer', () => {
  // Compare shapes, not loudness: 1 would be the same line.
  const like = (a, b) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) { ab += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2 } return ab / Math.sqrt(aa * bb) }
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) assert.ok(Math.abs(like(songs[i].line, songs[j].line)) < 0.4, `${i} and ${j}`)
})

test('Should_TellTwoDrummersApart_When_TheTempoIsTheSame', () => {
  const play = pattern => {
    const s = new Float32Array(20 * RATE)
    for (let b = 0; b < 36; b++) for (const [offset, hz, gain, decay] of pattern[b % pattern.length]) {
      const at = Math.round((0.5 + (b + offset) * 0.5) * RATE)
      for (let i = 0; i < 0.25 * RATE && at + i < s.length; i++) s[at + i] += Math.sin(i / RATE * hz * 2 * Math.PI) * Math.exp(-i / RATE * decay) * gain
    }
    return engine.examine(engine.listen(s, s))
  }
  const heavy = play([[[0, 55, 0.9, 9]]]), light = play([[[0, 55, 0.5, 20]], [[0, 1900, 0.5, 40], [0.5, 3000, 0.2, 60]]])
  assert.ok(Math.abs(heavy.facts.bpm - 120) < 0.5 && Math.abs(light.facts.bpm - 120) < 0.5)
  let apart = 0; for (let i = 0; i < heavy.line.length; i++) apart += Math.abs(heavy.line[i] - light.line[i]) / heavy.line.length
  assert.ok(apart > 0.5, `average distance ${apart} mm`)
})

test('Should_SurviveEveryLength', () => {
  for (const n of [1, 2, 440, 441, 442, 1031, 1032, 1033, 44099, 441000 - 1, 441000, 441001]) {
    const s = new Float32Array(n).fill(0.1), e = engine.examine(engine.listen(s, s))
    assert.ok(e.line.every(Number.isFinite)); assert.ok(e.remarks.length >= 1)
  }
})

test('Should_SpeakOnlyOfWhatWasMeasured_InEveryLanguage', () => {
  const read = l => JSON.parse(fs.readFileSync(new URL(`../site/i18n/${l}.json`, import.meta.url)))
  const keys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => typeof v === 'object' ? keys(v, `${p}${k}.`) : [p + k]).sort()
  const holes = (o, p = '') => Object.entries(o).flatMap(([k, v]) => typeof v === 'object' ? holes(v, `${p}${k}.`) : [`${p}${k}:${[...v.matchAll(/\{\w+\}/g)].map(String).sort()}`]).sort()
  const en = read('en')
  for (const l of ['pt-BR', 'es']) { assert.deepEqual(keys(read(l)), keys(en)); assert.deepEqual(holes(read(l)), holes(en)) }
  for (const l of ['en', 'pt-BR', 'es']) assert.doesNotMatch(JSON.stringify(read(l)), /[!¡]/)
  const source = fs.readFileSync(new URL('../site/js/engine.js', import.meta.url), 'utf8')
  for (const k of Object.keys(en.remarks)) assert.match(source, new RegExp(`'${k}'`))
})
