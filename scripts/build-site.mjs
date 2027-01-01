// Copy the site to dist/, with its fonts, and refuse to publish music or an engine that asks for anything.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), dist = path.join(root, 'dist')

const wasm = fs.readFileSync(path.join(root, 'site/arrhythm.wasm'))
const asks = WebAssembly.Module.imports(new WebAssembly.Module(wasm))
if (asks.length) throw new Error(`the engine must import nothing, found ${JSON.stringify(asks)}`)

fs.rmSync(dist, { recursive: true, force: true })
fs.cpSync(path.join(root, 'site'), dist, { recursive: true })
fs.mkdirSync(path.join(dist, 'fonts'), { recursive: true })
for (const w of [400, 700]) fs.copyFileSync(path.join(root, `node_modules/@fontsource/b612/files/b612-latin-${w}-normal.woff2`), path.join(dist, `fonts/b612-${w}.woff2`))
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(dist, 'LICENSE.txt'))
fs.copyFileSync(path.join(root, 'THIRD-PARTY-LICENSES.md'), path.join(dist, 'THIRD-PARTY-LICENSES.md'))
fs.writeFileSync(path.join(dist, '.nojekyll'), '')

const files = fs.readdirSync(dist, { recursive: true }).map(String)
const music = files.filter(f => /\.(mp3|m4a|aac|wav|flac|ogg|opus|aiff?)$/i.test(f))
if (music.length) throw new Error(`music in the site: ${music}`)
console.log(`dist: ${files.length} files, engine ${(wasm.length / 1024).toFixed(1)} KB`)
