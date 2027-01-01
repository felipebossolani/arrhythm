# Arrhythm

[Português](README.pt-BR.md) · [Español](README.es.md)

Drop a song and see its electrocardiogram. Every beat of the music becomes a heartbeat, the line is drawn while the song plays, and at the end the paper unfolds into a poster. The file never leaves your device.

**[felipebossolani.github.io/arrhythm](https://felipebossolani.github.io/arrhythm/)**

[![A song drawn as an electrocardiogram, then unfolded into a poster](docs/media/arrhythm-en.gif)](docs/media/arrhythm.mp4)

![The line jumps when the bass comes back](docs/media/live-en.jpg)
![The poster of a slow piano piece that stops and returns](docs/media/poster-en.jpg)
![A piece with no beat, drawn as it is](docs/media/quiet-en.jpg)

## Reading it

Each beat has the anatomy of a real one: P, QRS, T. Bass makes the peak taller, brightness makes it sharper, silence flattens it. A tempo change is an arrhythmia. A drop is a shock. When there is no clear beat, the page says so and the line follows the energy of the sound instead.

It reads songs, not people.

## How well it counts

On generated clicks, rock and four-on-the-floor, at 36 tempos from 60 to 200 BPM, the engine finds every rate to within 0.04 BPM and every beat to within 6 ms. On a syncopated drum and bass pattern it reads 31 of the 36, with beats within 11 ms, and counts the other 5 at half or double.

Real music is harder. On 126 recordings with a published tempo, about half of them used to calibrate the engine, it agreed on 75, counted half or double on 22, found no clear beat in 15 and was wrong on 14.

A 4-minute MP3 takes 0.8 s from file to first stroke in Chromium on a GitHub runner, 0.35 s of it in the engine. The pen follows the audio clock to within 1 ms there and runs at 60 frames per second. Each peak falls less than 30 ms from its beat, which the tests enforce. Bluetooth headphones add a delay that browsers do not always report.

The rate of real music is often ambiguous: 87 and 174 can be the same song. Half and Double, under the poster, count again.

## Build

Blood 0.0.29, clang 16 or later with `wasm-ld`, and Node 22.

```sh
npm ci
npm run build:engine   # engine/ to site/arrhythm.wasm
npm run build          # site/ to dist/
npm run serve          # http://127.0.0.1:8080/arrhythm/
npm test
npm run test:browser
```

The analysis, the beat tracking, the shape of the line and the three original pieces are written in [Blood](https://blood-lang.org) and compiled to WebAssembly with no imports. The browser decodes the file, plays it and draws. Choices are in [docs/decisions.md](docs/decisions.md).

## Credits

Inspired by [CAVA](https://github.com/karlstav/cava), with no code from it and no affiliation. Type: [B612](https://github.com/polarsys/b612) ([licenses](THIRD-PARTY-LICENSES.md)).

Created by [Felipe Bossolani](https://x.com/felipebossolani). [MIT](LICENSE).
