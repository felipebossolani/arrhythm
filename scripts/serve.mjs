// Serve dist/ under /arrhythm/, the way GitHub Pages does.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist'), BASE = '/arrhythm/'
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', woff2: 'font/woff2', svg: 'image/svg+xml', jpg: 'image/jpeg', png: 'image/png' }
export const serve = (port = 0) => new Promise(ready => {
  const s = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname)
    if (!p.startsWith(BASE)) { r.writeHead(302, { location: BASE }); return r.end() }
    p = path.join(dist, p.slice(BASE.length)); if (p === dist || p.endsWith(path.sep)) p = path.join(p, 'index.html')
    if (!p.startsWith(dist) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end() }
    r.writeHead(200, { 'content-type': TYPES[path.extname(p).slice(1)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(p).pipe(r)
  }).listen(port, '127.0.0.1', () => ready({ url: `http://127.0.0.1:${s.address().port}${BASE}`, close: () => s.close() }))
})
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await serve(Number(process.env.PORT) || 8080)).url)
