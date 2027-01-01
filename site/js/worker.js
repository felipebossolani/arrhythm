// Keeps the engine off the main thread. Holds the rows of one song, so counting again is instant.
import { loadEngine } from './engine.js'

const engine = fetch(new URL('../arrhythm.wasm', import.meta.url)).then(r => { if (!r.ok) throw new Error(`engine ${r.status}`); return r.arrayBuffer() }).then(loadEngine)
let rows = null

onmessage = async ({ data: { id, what, left, right, which, scale } }) => {
  try {
    const e = await engine, t0 = performance.now(), give = []
    let channels
    if (what === 'piece') {
      channels = e.piece(which); [left, right] = channels
      give.push(left.buffer, right.buffer)
    }
    if (left) rows = e.listen(left, right ?? left)
    const song = e.examine(rows, scale ?? 0)
    give.push(song.line.buffer, song.beats.buffer)
    postMessage({ id, song, channels, took: performance.now() - t0 }, give)
  } catch (error) { postMessage({ id, error: String(error?.message ?? error) }) }
}
