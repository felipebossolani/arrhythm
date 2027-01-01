// The smallest MP4 writer that phones and social networks accept: one H.264 track, perhaps one sound track.
const text = s => [...s].map(c => c.charCodeAt(0))
const u16 = n => [n >>> 8 & 255, n & 255]
const u32 = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255]
const zeros = n => new Array(n).fill(0)

function join(parts) {
  const flat = parts.map(p => p instanceof Uint8Array ? p : Uint8Array.from(p))
  const out = new Uint8Array(flat.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of flat) { out.set(p, at); at += p.length }
  return out
}
const box = (name, ...parts) => { const body = join(parts); return join([u32(body.length + 8), text(name), body]) }
const full = (name, version, flags, ...parts) => box(name, [version, ...u32(flags).slice(1)], ...parts)
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32)

/** Durations in runs of equal length. */
function times(track) {
  const runs = []
  for (const s of track.samples) { if (runs.at(-1)?.[1] === s.duration) runs.at(-1)[0]++; else runs.push([1, s.duration]) }
  return full('stts', 0, 0, u32(runs.length), runs.flat().flatMap(u32))
}

function trak(track, id, offset) {
  const { samples, scale, video } = track, length = samples.reduce((n, s) => n + s.duration, 0) - (track.skip ?? 0)
  const ms = Math.round(length / scale * 1000)
  const entry = video
    ? box('avc1', zeros(6), u16(1), zeros(16), u16(track.width), u16(track.height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff), box('avcC', track.config))
    : box(track.codec === 'opus' ? 'Opus' : 'mp4a', zeros(6), u16(1), zeros(8), u16(2), u16(16), u32(0), u32(scale * 65536), track.codec === 'opus' ? box('dOps', [0, 2], u16(track.skip), u32(scale), u16(0), [0]) : esds(track.config))
  const stbl = box('stbl',
    full('stsd', 0, 0, u32(1), entry),
    times(track),
    ...(video ? [full('stss', 0, 0, u32(samples.filter(s => s.key).length), samples.flatMap((s, i) => s.key ? u32(i + 1) : []))] : []),
    full('stsc', 0, 0, u32(1), u32(1), u32(samples.length), u32(1)),
    full('stsz', 0, 0, u32(0), u32(samples.length), samples.flatMap(s => u32(s.data.length))),
    full('stco', 0, 0, u32(1), u32(offset)))
  return box('trak',
    full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(ms), zeros(8), u16(0), u16(0), u16(video ? 0 : 0x100), u16(0), MATRIX, u32(video ? track.width * 65536 : 0), u32(video ? track.height * 65536 : 0)),
    box('edts', full('elst', 0, 0, u32(1), u32(ms), u32(track.skip ?? 0), u32(0x10000))),
    box('mdia',
      full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(length + (track.skip ?? 0)), u16(0x55c4), u16(0)),
      full('hdlr', 0, 0, u32(0), text(video ? 'vide' : 'soun'), zeros(12), text('Arrhythm'), [0]),
      box('minf', video ? full('vmhd', 0, 1, zeros(8)) : full('smhd', 0, 0, zeros(4)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stbl)))
}

function esds(config) {
  const tag = (id, ...parts) => { const body = join(parts); return join([[id, body.length], body]) }
  return full('esds', 0, 0, tag(3, u16(1), [0], tag(4, [0x40, 0x15, 0, 0, 0], u32(160000), u32(160000), tag(5, config)), tag(6, [2])))
}

/** Tracks: { video, width, height, codec, config, scale, skip, samples: [{ data, duration, key }] }. */
export function mp4(tracks) {
  const ftyp = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'))
  const ms = Math.max(...tracks.map(t => Math.round((t.samples.reduce((n, s) => n + s.duration, 0) - (t.skip ?? 0)) / t.scale * 1000)))
  const moov = start => {
    let at = start
    const parts = tracks.map((t, i) => { const b = trak(t, i + 1, at); at += t.samples.reduce((n, s) => n + s.data.length, 0); return b })
    return box('moov', full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)), ...parts)
  }
  // The index comes first, so the video starts before it has fully arrived. Its size does not depend on the offsets.
  const head = moov(moov(0).length + ftyp.length + 8)
  const data = tracks.flatMap(t => t.samples.map(s => s.data)), size = data.reduce((n, d) => n + d.length, 0)
  return new Blob([ftyp, head, Uint8Array.from([...u32(size + 8), ...text('mdat')]), ...data], { type: 'video/mp4' })
}
