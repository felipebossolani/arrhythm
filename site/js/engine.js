// A thin door to the Blood engine. Every buffer is borrowed for one call and given back.
export const RATE = 44100
export const LINE_RATE = 250
export const KIND = { normal: 0, stray: 1, shock: 2 }
const HOP = 441, REACH = 1032, BANDS = 24, BATCH = 1000

const FACTS = ['bpm', 'count', 'pause', 'pauseAt', 'peak', 'peakAt', 'shocks', 'strays', 'length', 'clarity', 'bass', 'bright', 'unrest', 'excerpt', 'range', 'swing', 'loud']
const REMARKS = {
  1: 'silent', 2: 'tooShort', 3: 'noPulse', 4: 'drumAndBass', 5: 'house', 6: 'hipHop', 7: 'ballad', 8: 'slow', 9: 'moderate', 10: 'brisk', 11: 'dancing', 12: 'fast',
  20: 'shockedOften', 21: 'shocked', 22: 'longPause', 23: 'manyStrays', 24: 'stray', 25: 'restless', 26: 'noBass', 27: 'machine', 28: 'allBass', 29: 'wideRange', 30: 'neverQuiet', 31: 'steady',
}

export async function loadEngine(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {})
  const x = instance.exports
  x.__wasm_call_ctors?.()

  /** Borrow buffers of these lengths, in 4-byte words, for the time of one call. */
  function borrow(sizes, use) {
    const at = []
    try {
      for (const n of sizes) {
        const p = x.blood_alloc(Math.max(n, 1) * 4, 16) >>> 0
        if (!p) throw new Error('out of memory')
        at.push(p)
      }
      return use(at, i => new Float32Array(x.memory.buffer, at[i], sizes[i]), i => new Uint32Array(x.memory.buffer, at[i], sizes[i]))
    } finally {
      at.forEach((p, i) => x.blood_free(p, Math.max(sizes[i], 1) * 4))
    }
  }

  return {
    exports: x,
    /** Measure a song. Its two channels may be the same array. */
    listen(left, right) {
      const count = Math.floor(left.length / HOP) + 1
      const rows = new Float32Array(count * BANDS)
      const span = (BATCH - 1) * HOP + 2 * REACH
      borrow([span, span, BATCH * BANDS], (at, f32) => {
        for (let first = 0; first < count; first += BATCH) {
          const n = Math.min(BATCH, count - first)
          const from = first * HOP - REACH, size = (n - 1) * HOP + 2 * REACH
          ;[left, right].forEach((channel, i) => {
            const room = f32(i)
            room.fill(0)
            const a = Math.max(from, 0), b = Math.min(from + size, channel.length)
            if (b > a) room.set(channel.subarray(a, b), a - from)
          })
          if (x.arrhythm_listen(at[0], size, at[1], size, at[2], n * BANDS) !== n) throw new Error('the engine refused the sound')
          rows.set(f32(2).subarray(0, n * BANDS), first * BANDS)
        }
      })
      return rows
    },
    /** Read the rows. `scale` is 0 to decide freely, 1 to count half as fast, 2 for twice as fast. */
    examine(rows, scale = 0) {
      const seconds = rows.length / BANDS / 100
      const points = Math.ceil(seconds * LINE_RATE), room = Math.ceil(seconds * 8 + 16) * 4
      return borrow([rows.length, points, room, FACTS.length, 4], (at, f32, u32) => {
        f32(0).set(rows)
        const count = x.arrhythm_examine(at[0], rows.length, scale, at[1], points, at[2], room, at[3], FACTS.length, at[4], 4)
        if (count < 0) throw new Error('the engine refused the rows')
        const facts = Object.fromEntries(FACTS.map((name, i) => [name, f32(3)[i]]))
        const notes = u32(4)
        return { line: f32(1).slice(), beats: f32(2).slice(0, count * 4), facts, remarks: [...notes.subarray(0, notes[3])].map(n => REMARKS[n]) }
      })
    },
    /** Play one of our own pieces. */
    piece(which) {
      const n = x.arrhythm_piece_length(which) >>> 0
      return borrow([n, n], (at, f32) => {
        x.arrhythm_piece(which, at[0], n, at[1], n)
        return [f32(0).slice(), f32(1).slice()]
      })
    },
  }
}
