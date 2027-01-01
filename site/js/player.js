// Plays the song and the scratch of the pen, and knows which moment is being heard right now.
import { RATE as LINE } from './ink.js'

export class Player {
  constructor() { this.ctx = null; this.source = null; this.buffer = null; this.offset = 0; this.playing = false; this.scratch = true }

  /** Must be called from a click or a key, or browsers keep the sound off. */
  wake() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: 'interactive' })
      const n = this.ctx.sampleRate * 2, noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = noise.getChannelData(0)
      for (let i = 0, s = 1; i < n; i++) { s = (s * 48271) % 2147483647; d[i] = s / 1073741823.5 - 1 }
      const pen = this.ctx.createBufferSource(), body = this.ctx.createBiquadFilter(), edge = this.ctx.createBiquadFilter()
      pen.buffer = noise; pen.loop = true
      body.type = 'bandpass'; body.frequency.value = 3400; body.Q.value = 0.8
      edge.type = 'highpass'; edge.frequency.value = 1500
      this.pen = this.ctx.createGain(); this.pen.gain.value = 0
      pen.connect(body).connect(edge).connect(this.pen).connect(this.ctx.destination)
      pen.start()
    }
    if (this.ctx.state !== 'running') return this.ctx.resume()
  }

  /** `channels` are one or two Float32Arrays at 44100 Hz, or an AudioBuffer. */
  load(channels, line) {
    this.stop()
    if (Array.isArray(channels)) {
      this.buffer = this.ctx.createBuffer(channels.length, channels[0].length, 44100)
      channels.forEach((c, i) => this.buffer.copyToChannel(c, i))
    } else this.buffer = channels
    this.line = line; this.offset = 0
  }

  play(from = this.offset) {
    if (!this.buffer) return
    this.halt()
    this.offset = Math.min(Math.max(from, 0), this.buffer.duration)
    this.source = this.ctx.createBufferSource()
    this.source.buffer = this.buffer
    this.source.connect(this.ctx.destination)
    this.began = this.ctx.currentTime + 0.02
    this.source.start(this.began, this.offset)
    this.playing = true; this.apart = undefined
  }
  pause() { if (!this.playing) return; this.offset = this.time(); this.halt() }
  stop() { this.halt(); this.offset = 0 }
  halt() { if (this.source) { this.source.onended = null; try { this.source.stop() } catch { /* never started */ } this.source.disconnect(); this.source = null } this.playing = false; this.hush() }

  /** The second of the song that is leaving the speakers at this instant. */
  time() {
    if (!this.playing) return this.offset
    const c = this.ctx, late = c.outputLatency || c.baseLatency || 0
    let now = c.currentTime - late
    // The audio clock ticks in blocks. The timestamp tells when the last tick was, so we can count on from it.
    const s = c.getOutputTimestamp?.()
    if (s && s.performanceTime > 0) {
      const fine = s.contextTime + (performance.now() - s.performanceTime) / 1000
      if (fine <= c.currentTime + 0.01 && fine > c.currentTime - 0.6) now = fine
    }
    // Both clocks run evenly but are read unevenly. Follow their distance slowly, and the pen does not tremble.
    const wall = performance.now() / 1000, apart = now - wall
    this.apart = this.apart === undefined || Math.abs(apart - this.apart) > 0.1 ? apart : this.apart + (apart - this.apart) * 0.05
    return Math.min(Math.max(this.offset + wall + this.apart - this.began, this.offset), this.buffer.duration)
  }
  get ended() { return this.playing && this.time() >= this.buffer.duration - 0.005 }

  /** Let the pen be heard at the speed it moves. */
  scrape(time) {
    if (!this.pen) return
    const i = Math.floor((time + 0.012) * LINE), a = this.line?.[i] ?? 0, b = this.line?.[i + 3] ?? a
    const loud = this.scratch && this.playing ? Math.min(0.0022 + Math.abs(b - a) * 0.0035, 0.03) : 0
    this.pen.gain.setTargetAtTime(loud, this.ctx.currentTime, 0.006)
  }
  hush() { this.pen?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01) }
}
