# Pitch Black

**Play it: <https://pitch-black.hightower.space/>**

You are in the center of a rectangle with a monster chasing you from one of the corners.

Your job is to survive as long as you can... by only listening.

Your score is how many seconds you stay alive.

## Running it locally

ES modules need to be served over HTTP, so open it through a local server rather
than double-clicking the file:

```sh
npm run serve      # python3 -m http.server 8000
```

Then visit <http://localhost:8000/>.

## What counts as a good score

| Score | What it means |
| --- | --- |
| ~11s | You did not move. |
| ~19s | About what running blindly in a straight line gets you. |
| 30s | Solid — you are reading the cues. |
| **60s** | A good run, and the moment the monster becomes faster than you. |
| 90s+ | You are surviving purely on out-turning something quicker than you. |

**A minute is the number to beat**, because that is where the game stops being
about navigation and starts being about reflexes.

## Layout

```
index.html            text chrome only; no board is drawn during play
src/logic.js          pure state stepping + the audio mapping curves
src/audio.js          the Web Audio graph
src/map.js            canvas rendering: the end-of-run map and the debug board
src/main.js           frame loop, input, DOM
test/logic.test.js    unit tests for the mechanics and the mappings
test/map.test.js      unit tests for the board-to-canvas projection
CNAME                 custom domain for GitHub Pages
.nojekyll             skip the Jekyll build; nothing here needs it
```

`logic.js` deliberately touches neither the DOM nor Web Audio, so the physics
and the pan/pitch/gain curves are testable in plain node:

```sh
npm test
```
