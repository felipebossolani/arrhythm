// Paper and ink. The live strip, the poster and the video all draw with these.
export const PAPER = '#fdeeea', FINE = '#f7d5ce', BOLD = '#eaaba1', INK = '#2c0b10', RED = '#8f1d22'
export const RATE = 250

/** Millimetre paper. `mm` is the size of one small square; `x0` and `y0` say where the squares begin. */
export function grid(ctx, x, y, w, h, mm, { x0 = x, y0 = y, line = 1 } = {}) {
  ctx.save()
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip()
  for (const [step, colour, width] of [[mm, FINE, line], [mm * 5, BOLD, line]]) {
    ctx.beginPath()
    for (let i = Math.floor((x - x0) / step); x0 + i * step <= x + w; i++) { const p = Math.round(x0 + i * step) + width / 2; ctx.moveTo(p, y); ctx.lineTo(p, y + h) }
    for (let i = Math.floor((y - y0) / step); y0 + i * step <= y + h; i++) { const p = Math.round(y0 + i * step) + width / 2; ctx.moveTo(x, p); ctx.lineTo(x + w, p) }
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke()
  }
  ctx.restore()
}

// The hand is never quite steady. Same place, same wobble.
const grain = i => { const a = Math.floor(i / 9), f = i / 9 - a, h = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s) }; return h(a) * (1 - f) + h(a + 1) * f }

/** Pen pressure at a point: heavy when the pen lingers, light when it flies. */
function pressure(line, i) {
  const a = line[Math.max(i - 1, 0)] ?? 0, b = line[i] ?? 0, c = line[Math.min(i + 1, line.length - 1)] ?? 0
  const speed = (Math.abs(b - a) + Math.abs(c - b)) / 2
  return 0.55 + 0.75 / (1 + speed * 1.4) + 0.1 * (grain(i) - 0.5)
}

const LEVELS = 20

/**
 * Draw the line from second `from` to second `to`.
 * `x(seconds)` and `y(millimetres)` place it; `weight` is the width of an ordinary stroke.
 */
export function ink(ctx, line, from, to, x, y, weight, colour = INK) {
  const at = s => { const p = Math.min(Math.max(s * RATE, 0), line.length - 1), i = Math.floor(p), f = p - i; return line[i] * (1 - f) + (line[Math.min(i + 1, line.length - 1)] ?? 0) * f }
  if (!line.length || to <= from) return
  const first = Math.max(Math.floor(from * RATE) + 1, 0), last = Math.min(Math.ceil(to * RATE) - 1, line.length - 1)
  ctx.save()
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = colour
  let px = x(from), py = y(at(from)), level = -1
  const step = (qx, qy, i) => {
    const want = Math.round(pressure(line, i) * LEVELS)
    if (want !== level) {
      if (level >= 0) ctx.stroke()
      ctx.beginPath(); ctx.moveTo(px, py)
      ctx.lineWidth = weight * want / LEVELS; level = want
    }
    ctx.lineTo(qx, qy); px = qx; py = qy
  }
  for (let i = first; i <= last; i++) step(x(i / RATE), y(line[i]), i)
  step(x(to), y(at(to)), Math.max(last, 0))
  ctx.stroke()
  // The pen stops for an instant where it turns, and leaves a little more ink there.
  ctx.beginPath()
  for (let i = Math.max(first, 2); i <= last - 2; i++) {
    const v = line[i], bend = Math.min(Math.abs(v - line[i - 2]), Math.abs(v - line[i + 2]))
    if (bend > 1.2 && (v - line[i - 1]) * (line[i + 1] - v) <= 0) {
      const r = weight * Math.min(0.5 + bend * 0.045, 0.95), cx = x(i / RATE), cy = y(v)
      ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, 7)
    }
  }
  ctx.fill()
  ctx.restore()
}

/** Ink spreading into the paper where the pen rests. `seconds` is how long it has rested. */
export function pool(ctx, x, y, weight, seconds) {
  const r = weight * (0.7 + 1.5 * (1 - Math.exp(-seconds / 2.2)))
  ctx.save()
  ctx.fillStyle = INK
  ctx.beginPath()
  for (let a = 0; a <= 24; a++) {
    const t = a / 24 * Math.PI * 2, q = r * (1 + 0.09 * Math.sin(t * 3 + 1) + 0.06 * Math.sin(t * 5))
    ctx.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q)
  }
  ctx.fill()
  ctx.restore()
}

export const clock = s => { s = Math.max(0, Math.floor(s + 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
