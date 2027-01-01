# Decisions

**Counting**
- The engine decides the rate. Half and Double count again, because 87 and 174 are often the same song.
- The weights of the tempo model were searched on 61 recordings with published tempos and checked on 61 others. The recordings are not in this repository.
- Below a clarity of 0.17 there is no pulse: the rate is a dash and the line follows the energy of the sound. No beats are invented. Some rhythmic acoustic music falls below it too; saying nothing was preferred to saying something false.
- A genre is named only when rate, bass and attack pattern agree. Otherwise the joke is about the numbers.
- A shock is the bass coming back at least 7 dB louder. A stray is a lasting change of tempo; octave jumps do not count.

**Line**
- 25 mm/s and 10 mm/mV, like the paper in a hospital. The R peak falls on the beat.
- The same file gives the same pixels in the same browser. Browsers decode MP3 and AAC slightly differently, so two browsers may differ.
- No print date on the poster, for the same reason.

**Sharing**
- The video of someone else's music is always silent. Our own three pieces have sound.
- Two posters from one drawing: 1080 x 1350 with the X handle, and 3240 x 4050 for printing with the address only.
- Links carry the rate and the address of the page, never the title.
- MP4 where the browser can encode it, WebM where it cannot, with a warning that WhatsApp and X may refuse it.

**Page**
- No YouTube links: reading one needs a server, and there is none. A short note tells people to find an extractor themselves and names no service.
- Files up to 10 minutes: one song, not a set, and small enough to fit in a phone's memory.
- A content security policy forbids the page to talk to any other site, and a test watches every request.
- B612 was drawn for aircraft cockpits. It reads like an instrument, and its license is open.
- The compiled engine is committed, so the site can be served without a Blood toolchain. CI compiles it again.
