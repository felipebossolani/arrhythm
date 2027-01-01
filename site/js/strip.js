// The live strip: paper rolls to the left under a pen that only moves up and down.
// With reduced motion the paper stands still and the pen walks across it instead.
import { BOLD, INK, PAPER, RATE, grid, ink, pool } from './ink.js'

export const SPEED = 25 // millimetres of paper per second, as in every hospital
const BASE = 0.67 // the resting line, as a share of the height
const EMPTY = new Float32Array(0)

export class Strip {
  /** `still` keeps the paper in place. `width`, `height` and `dpr` fix the size of a strip that is not on the page. */
  constructor(canvas, { still = false, ...fixed } = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false })
    this.still = still; this.fixed = fixed.width ? fixed : null
    this.line = EMPTY; this.tiles = new Map(); this.spare = []; this.stains = []
    this.drawn = 0; this.start = 0; this.rest = 0; this.last = 0
    this.resize()
  }

  /** Put another line under the pen. It begins at `start` seconds; before that the paper is blank. */
  load(line, start = 0) { this.line = line; this.stains = []; this.start = start; this.wipe(start) }

  resize() {
    const box = this.fixed ?? this.canvas.getBoundingClientRect(), dpr = this.fixed ? 1 : Math.min(window.devicePixelRatio || 1, 2.5)
    const w = Math.max(1, Math.round(box.width * dpr)), h = Math.max(1, Math.round(box.height * dpr))
    if (w === this.canvas.width && h === this.canvas.height && this.mm) return
    this.canvas.width = w; this.canvas.height = h; this.dpr = dpr
    this.mm = Math.max(2, Math.round(h / 60)) // 60 mm of paper, whole pixels so the squares stay crisp
    this.pps = this.mm * SPEED
    this.weight = Math.max(1.5 * dpr, this.mm * 0.34)
    this.pen = Math.round(w * (box.width < 700 ? 0.74 : 0.8))
    this.base = Math.round(h * BASE / this.mm / 5) * this.mm * 5
    this.tile = this.mm * 5 * Math.ceil(w / 2 / this.mm / 5)
    this.tiles.clear(); this.spare = []
    this.wipe(this.last)
  }

  wipe(time) {
    for (const t of this.tiles.values()) this.spare.push(t)
    this.tiles.clear()
    this.drawn = Math.max(this.start, time - (this.pen + this.tile) / this.pps)
    this.last = time
  }

  get(i) {
    let t = this.tiles.get(i)
    if (!t) {
      t = this.spare.pop() ?? Object.assign(document.createElement('canvas'), { width: this.tile, height: this.canvas.height })
      const c = t.getContext('2d', { alpha: false })
      c.fillStyle = PAPER; c.fillRect(0, 0, t.width, t.height)
      grid(c, 0, 0, t.width, t.height, this.mm, { x0: 0, y0: this.base % (this.mm * 5), line: Math.max(1, Math.round(this.dpr * 0.75)) })
      this.tiles.set(i, t)
    }
    return t
  }

  height(time) {
    const p = Math.min(Math.max(time * RATE, 0), this.line.length - 1), i = Math.floor(p)
    return this.line.length ? this.line[i] * (1 - p + i) + (this.line[i + 1] ?? this.line[i]) * (p - i) : 0
  }
  y = mm => this.base - mm * this.mm

  /** Move the pen to `time`. `resting` says the paper stands still, so ink gathers. */
  draw(time, resting, dt) {
    if (time < this.last - 0.001 || time - this.last > 1.5) this.wipe(time)
    const { ctx, tile, pps } = this
    if (resting) this.rest += dt
    else {
      if (this.rest > 0.25) this.stains.push([this.last, this.rest])
      this.rest = 0
    }
    if (time > this.drawn) {
      // Overlap by a little, so strokes join.
      const from = Math.max(this.drawn - 0.012, this.start)
      for (let i = Math.floor(from * pps / tile); i <= Math.floor((time * pps + this.weight) / tile); i++) {
        const c = this.get(i).getContext('2d'), x = s => s * pps - i * tile
        if (this.line.length) ink(c, this.line, Math.max(from, (i * tile - this.weight * 2) / pps), Math.min(time, ((i + 1) * tile + this.weight * 2) / pps), x, this.y, this.weight)
        else { c.strokeStyle = INK; c.lineWidth = this.weight * 1.1; c.lineCap = 'round'; c.beginPath(); c.moveTo(x(from), this.base); c.lineTo(x(time), this.base); c.stroke() }
      }
      for (const [at, seconds] of this.stains) if (at > this.drawn - 1 && at <= time) {
        for (const i of new Set([Math.floor((at * pps - 9) / tile), Math.floor((at * pps + 9) / tile)])) if (this.tiles.has(i)) pool(this.tiles.get(i).getContext('2d'), at * pps - i * tile, this.y(this.height(at)), this.weight, seconds)
      }
      this.drawn = time
    }
    this.last = time
    const edge = this.still ? Math.floor((time - this.start) * pps / this.pen) * this.pen + this.start * pps : time * pps - this.pen
    const left = Math.round(edge), tip = this.still ? time * pps - left : this.pen
    for (let i = Math.floor(left / tile); i * tile < left + this.canvas.width; i++) ctx.drawImage(this.get(i), i * tile - left, 0)
    for (const [i, t] of this.tiles) if ((i + 1) * tile < left - tile) { this.tiles.delete(i); if (this.spare.length < 3) this.spare.push(t) }
    const y = this.y(this.height(time))
    if (this.rest > 0.05) pool(ctx, tip, y, this.weight, this.rest)
    this.arm(tip, y)
    ctx.fillStyle = BOLD
    ctx.fillRect(0, 0, this.canvas.width, Math.round(this.dpr)); ctx.fillRect(0, this.canvas.height - Math.round(this.dpr), this.canvas.width, Math.round(this.dpr))
  }

  /** The stylus: a thin arm that swings from a pivot beyond the right edge. */
  arm(x, y) {
    const { ctx, mm, dpr } = this, far = x + Math.max(this.canvas.width - x, mm * 30) + mm * 6, py = this.base + (y - this.base) * 0.12
    const angle = Math.atan2(py - y, far - x), nx = -Math.sin(angle), ny = Math.cos(angle)
    ctx.save()
    ctx.fillStyle = 'rgba(44,11,16,.09)'
    this.blade(x + mm * 0.5, y + mm * 1.3, far, py + mm * 2.2, nx, ny, mm)
    ctx.fillStyle = '#57464a'
    this.blade(x, y, far, py, nx, ny, mm)
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = dpr * 0.8
    ctx.beginPath(); ctx.moveTo(x + mm * 4, y + (py - y) * mm * 4 / (far - x)); ctx.lineTo(far, py); ctx.stroke()
    ctx.fillStyle = INK
    ctx.beginPath(); ctx.arc(x, y, this.weight * 0.75, 0, 7); ctx.fill()
    ctx.restore()
  }
  blade(x, y, far, py, nx, ny, mm) {
    const { ctx } = this
    ctx.beginPath(); ctx.moveTo(x, y)
    ctx.lineTo(x + mm * 3 + nx * mm * 0.42, y + (py - y) * mm * 3 / (far - x) + ny * mm * 0.42)
    ctx.lineTo(far + nx * mm * 0.6, py + ny * mm * 0.6); ctx.lineTo(far - nx * mm * 0.6, py - ny * mm * 0.6)
    ctx.lineTo(x + mm * 3 - nx * mm * 0.42, y + (py - y) * mm * 3 / (far - x) - ny * mm * 0.42)
    ctx.fill()
  }
}
