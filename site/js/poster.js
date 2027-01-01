// The poster: a whole song as rows of ECG. Drawn in units of a 1080 x 1350 sheet, at any size.
import { INK, PAPER, RED, clock, grid, ink } from './ink.js'
import { SPEED } from './strip.js'

export const WIDTH = 1080, HEIGHT = 1350
const MM = 6, SIDE = 60, INNER = WIDTH - 2 * SIDE
const FACE = 'B612, "Noto Sans", "Noto Sans CJK JP", sans-serif'
export const X_LOGO = 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z'

/** How many rows a song takes: enough to read a beat, never so many that rows collide. */
export const rowsFor = seconds => Math.min(18, Math.max(3, Math.round(seconds / (seconds < 90 ? 9 : 9 + (seconds - 90) / 18))))

function wrap(ctx, text, width, most = Infinity) {
  const lines = ['']
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
    if (ctx.measureText(next).width <= width) { lines[lines.length - 1] = next; continue }
    if (lines.at(-1)) lines.push('')
    // A word longer than the line is cut where it must be.
    for (const letter of word) { if (ctx.measureText(lines.at(-1) + letter).width > width) lines.push(''); lines[lines.length - 1] += letter }
  }
  if (lines.length > most) {
    lines.length = most
    while (ctx.measureText(`${lines[most - 1]}…`).width > width) lines[most - 1] = lines[most - 1].slice(0, -1)
    lines[most - 1] = `${lines[most - 1].trimEnd()}…`
  }
  return lines
}

/**
 * @param song  { line, facts }
 * @param words { title, facts: [[label, value]], remarks: [text], strip: text, home: text }
 * @param signed whether the X handle is printed, for the version made to be shared
 */
export function poster(ctx, scale, song, words, signed) {
  const { line, facts } = song, seconds = facts.length
  ctx.save()
  ctx.scale(scale, scale)
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, WIDTH, HEIGHT)
  // The grid stops short of the edge, as a printer leaves it.
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0)
  const s = scale
  grid(ctx, 30 * s, 330 * s, 1020 * s, 930 * s, MM * s, { x0: 30 * s, y0: 330 * s, line: Math.max(1, Math.round(s)) })
  ctx.restore()

  const say = (text, x, y, size, { bold = false, colour = INK, align = 'left' } = {}) => {
    ctx.font = `${bold ? 700 : 400} ${size}px ${FACE}`; ctx.fillStyle = colour; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'
    ctx.fillText(text, x, y)
  }

  // Name of the patient, as large as it fits on two lines.
  let size = 62, lines
  for (;; size -= 4) {
    ctx.font = `700 ${size}px ${FACE}`
    lines = wrap(ctx, words.title, INNER, size <= 34 ? 2 : Infinity)
    if (lines.length === 1 || (size <= 46 && lines.length === 2) || size <= 34) break
  }
  let y = lines.length === 1 ? 112 : 88
  lines.forEach((l, i) => say(l, SIDE - size * 0.04, y + i * size * 1.12, size, { bold: true }))

  // Measurements on the left, the reading on the right.
  const top = 184
  words.facts.forEach(([label, value], i) => {
    say(label, SIDE, top + i * 29, 19)
    say(value, SIDE + 385, top + i * 29, 19, { bold: true, align: 'right' })
  })
  let ty = top
  const right = 520
  for (const [i, text] of words.remarks.entries()) {
    ctx.font = `${i ? 400 : 700} 19px ${FACE}`
    for (const l of wrap(ctx, text, WIDTH - SIDE - right)) { say(l, right, ty, 19, { bold: !i, colour: i ? INK : RED }); ty += 26 }
    ty += 5
  }

  // The whole song.
  const count = rowsFor(seconds), stripTop = 1092, first = 352
  const pitch = (stripTop - first) / count, each = seconds / count
  const tall = Math.min(pitch * 0.031, 3.1)
  const weight = Math.max(1.25, 2.1 - count * 0.045)
  for (let r = 0; r < count; r++) {
    const base = first + pitch * (r + 0.72), from = r * each
    ink(ctx, line, from, Math.min(from + each, seconds), t => SIDE + 48 + (t - from) / each * (INNER - 48), mm => base - mm * tall, weight)
    say(clock(from), SIDE + 34, base + 5, 14, { align: 'right' })
  }

  // The moment worth a closer look, at true speed.
  const span = (INNER - 48) / MM / SPEED, base = 1206
  const from = Math.max(0, Math.min(facts.excerpt + (facts.shocks ? 1.4 : 1), seconds - span))
  const reach = Math.min(span, seconds)
  const near = 3.1
  // Calibration mark: 10 mm tall, 5 mm wide.
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.lineJoin = 'miter'
  ctx.beginPath(); ctx.moveTo(SIDE - 12, base); ctx.lineTo(SIDE - 4, base); ctx.lineTo(SIDE - 4, base - 10 * near); ctx.lineTo(SIDE + 20, base - 10 * near); ctx.lineTo(SIDE + 20, base); ctx.lineTo(SIDE + 30, base); ctx.stroke()
  ink(ctx, line, from, from + reach, t => SIDE + 48 + (t - from) * SPEED * MM, mm => base - mm * near, 2.5)
  say(clock(from), SIDE + 48, 1248, 14)
  say(words.strip, WIDTH - SIDE, 1248, 14, { align: 'right' })

  // Where it came from.
  say(words.home, SIDE, 1306, 17)
  if (signed) {
    const handle = '@felipebossolani'
    say(handle, WIDTH - SIDE, 1306, 17, { align: 'right' })
    const w = ctx.measureText(handle).width
    ctx.save(); ctx.translate(WIDTH - SIDE - w - 28, 1291); ctx.scale(0.75, 0.75); ctx.fillStyle = INK; ctx.fill(new Path2D(X_LOGO)); ctx.restore()
  }
  ctx.restore()
}
