// Examine our pieces, or raw stereo f32 files at 44100 Hz: node scripts/examine.mjs [file.f32 ...]
import fs from 'node:fs'
import { loadEngine } from '../site/js/engine.js'
const engine = await loadEngine(fs.readFileSync(new URL('../site/arrhythm.wasm', import.meta.url)))
const files = process.argv.slice(2)
const songs = files.length ? files.map(f => {
  const b = fs.readFileSync(f), all = new Float32Array(b.buffer, b.byteOffset, b.length >> 2), n = all.length >> 1
  const l = new Float32Array(n), r = new Float32Array(n)
  for (let i = 0; i < n; i++) { l[i] = all[i * 2]; r[i] = all[i * 2 + 1] }
  return [f, () => [l, r]]
}) : [0, 1, 2].map(i => [`piece ${i}`, () => engine.piece(i)])
for (const [name, get] of songs) {
  const t0 = performance.now(), [l, r] = get(), t1 = performance.now()
  const rows = engine.listen(l, r), t2 = performance.now()
  const e = engine.examine(rows), t3 = performance.now()
  console.log(name, { made: Math.round(t1 - t0), listen: Math.round(t2 - t1), examine: Math.round(t3 - t2) }, e.remarks)
  console.log(Object.entries(e.facts).map(([k, v]) => `${k}=${+v.toFixed(3)}`).join(' '))
  const kinds = []
  for (let i = 0; i < e.beats.length; i += 4) if (e.beats[i + 2]) kinds.push(`${e.beats[i + 2] === 2 ? 'shock' : 'stray'}@${e.beats[i].toFixed(2)}`)
  const heights = []; for (let i = 0; i < e.beats.length; i += 4) heights.push(Math.round(e.beats[i + 1]))
  console.log(kinds.join(' '), '\n', heights.slice(0, 200).join(' '))
}
