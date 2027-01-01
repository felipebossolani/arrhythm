// Ten seconds of the trace as a video, made on the device. Silent, unless the music is ours.
import { INK, PAPER, RED } from './ink.js'
import { mp4 } from './mp4.js'
import { X_LOGO } from './poster.js'
import { Strip } from './strip.js'

export const SECONDS = 10
const W = 1080, H = 1350, FACE = 'B612, "Noto Sans", "Noto Sans CJK JP", sans-serif'

/** Everything that does not move, and the strip in the middle. */
function scene(song, words) {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = canvas.getContext('2d', { alpha: false })
  const strip = new Strip(document.createElement('canvas'), { width: W, height: 780 })
  strip.load(song.line, 0)
  const from = Math.max(0, Math.min(song.facts.excerpt, song.facts.length - SECONDS))
  const fit = (text, size, bold) => { do ctx.font = `${bold ? 700 : 400} ${size}px ${FACE}`; while (ctx.measureText(text).width > W - 120 && (size -= 2) > 20); while (ctx.measureText(text).width > W - 120) text = `${text.slice(0, -2)}…`; return text }
  return { canvas, from, draw(t) {
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = INK; ctx.textAlign = 'left'
    let line = fit(words.title, 60, true); ctx.fillText(line, 58, 130)
    ctx.fillStyle = RED
    line = fit(words.remark, 27, false); ctx.fillText(line, 60, 190)
    strip.draw(from + t, false, 0)
    ctx.drawImage(strip.canvas, 0, 280)
    ctx.fillStyle = INK; ctx.font = `400 24px ${FACE}`
    ctx.fillText(words.strip, 60, 1112)
    ctx.fillText(words.home, 60, 1270)
    ctx.textAlign = 'right'; ctx.fillText('@felipebossolani', W - 60, 1270)
    const w = ctx.measureText('@felipebossolani').width
    ctx.save(); ctx.translate(W - 60 - w - 36, 1250); ctx.fill(new Path2D(X_LOGO)); ctx.restore()
  } }
}

async function sound(buffer, from) {
  if (!window.AudioEncoder) return null
  const rate = 48000, room = new OfflineAudioContext(2, SECONDS * rate, rate), source = room.createBufferSource(), gain = room.createGain()
  source.buffer = buffer; source.connect(gain).connect(room.destination)
  gain.gain.setValueAtTime(0, 0); gain.gain.linearRampToValueAtTime(1, 0.02); gain.gain.setValueAtTime(1, SECONDS - 0.4); gain.gain.linearRampToValueAtTime(0, SECONDS)
  source.start(0, from)
  const pcm = await room.startRendering()
  for (const codec of ['mp4a.40.2', 'opus']) {
    const config = { codec, sampleRate: rate, numberOfChannels: 2, bitrate: 160000 }
    if (!(await AudioEncoder.isConfigSupported(config).catch(() => null))?.supported) continue
    const samples = []
    let description, failed
    // Packets have a fixed length in both formats. Safari reports the length of the whole sound instead.
    const encoder = new AudioEncoder({
      output(chunk, meta) { description ??= meta?.decoderConfig?.description; const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data, duration: codec === 'opus' ? 960 : 1024, key: true }) },
      error(e) { failed = e },
    })
    encoder.configure(config)
    const n = pcm.length, data = new Float32Array(n * 2)
    data.set(pcm.getChannelData(0)); data.set(pcm.getChannelData(1), n)
    const all = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: 0, data })
    encoder.encode(all); all.close()
    await encoder.flush().catch(e => { failed = e })
    encoder.close()
    if (failed || !samples.length || (codec !== 'opus' && !description)) continue
    const bytes = description && new Uint8Array(ArrayBuffer.isView(description) ? description.buffer.slice(description.byteOffset, description.byteOffset + description.byteLength) : description)
    return { codec: codec === 'opus' ? 'opus' : 'aac', config: bytes, scale: rate, skip: codec === 'opus' ? 312 : 1024, samples }
  }
  return null
}

async function encode(song, words, own, progress) {
  if (!window.VideoEncoder) return null
  let config, fps
  for (const [f, codec] of [[60, 'avc1.64002a'], [60, 'avc1.4d002a'], [30, 'avc1.640028'], [30, 'avc1.42e028']]) {
    const c = { codec, width: W, height: H, bitrate: 6e6, framerate: f, avc: { format: 'avc' } }
    if ((await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported) { config = c; fps = f; break }
  }
  if (!config) return null
  const { canvas, from, draw } = scene(song, words), samples = []
  let description, failed
  const encoder = new VideoEncoder({
    output(chunk, meta) { description ??= meta?.decoderConfig?.description; const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data, duration: 1, key: chunk.type === 'key' }) },
    error(e) { failed = e },
  })
  encoder.configure(config)
  const count = SECONDS * fps
  for (let i = 0; i < count && !failed; i++) {
    draw(i / fps)
    const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) })
    encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 }); frame.close()
    if (i % 5 === 4) { progress(i / count); await new Promise(r => setTimeout(r)) }
    while (encoder.encodeQueueSize > 8 && !failed) await new Promise(r => setTimeout(r, 4))
  }
  if (!failed) await encoder.flush().catch(e => { failed = e })
  if (encoder.state !== 'closed') encoder.close()
  if (failed || !description || samples.length !== count) return null
  const config8 = new Uint8Array(ArrayBuffer.isView(description) ? description.buffer.slice(description.byteOffset, description.byteOffset + description.byteLength) : description)
  const tracks = [{ video: true, width: W, height: H, config: config8, scale: fps, samples }]
  if (own) { const s = await sound(own, from); if (s) tracks.push(s) }
  return { blob: mp4(tracks), type: 'mp4' }
}

/** The slow way, for browsers without an encoder of their own: film the canvas for ten seconds. */
async function film(song, words, own, progress) {
  const type = ['video/mp4;codecs=avc1.42e028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported(t))
  if (!type) return null
  const { canvas, from, draw } = scene(song, words)
  draw(0)
  const stream = canvas.captureStream(30)
  let ctx, source
  if (own) {
    ctx = new AudioContext(); const out = ctx.createMediaStreamDestination()
    source = ctx.createBufferSource(); source.buffer = own; source.connect(out); stream.addTrack(out.stream.getAudioTracks()[0])
  }
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6 }), parts = []
  recorder.ondataavailable = e => parts.push(e.data)
  const done = new Promise(r => { recorder.onstop = r })
  recorder.start(); source?.start(0, from)
  const start = performance.now()
  await new Promise(end => { const step = () => { const t = (performance.now() - start) / 1000; draw(Math.min(t, SECONDS)); progress(Math.min(t / SECONDS, 1)); if (t < SECONDS) requestAnimationFrame(step); else end() }; step() })
  recorder.stop(); await done; ctx?.close()
  return { blob: new Blob(parts, { type: type.split(';')[0] }), type: type.includes('mp4') ? 'mp4' : 'webm' }
}

/** `own` is the sound of one of our pieces, or null for anyone else's music. */
export async function video(song, words, own, progress = () => {}) {
  return await encode(song, words, own, progress) ?? await film(song, words, own, progress)
}
