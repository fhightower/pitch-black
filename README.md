# Pitch Black

**Play it: <https://pitch-black.hightower.space/>**

A chase game with no picture. You are a square on a rectangular board, something
is hunting you, and the only way to know where it is is to listen.

Your score is how many seconds you stay alive.

## Play

**Headphones are required** — the whole game is in the stereo field.

Move with `WASD` or the arrow keys. Press `` ` `` to toggle a debug view that
draws the real board; it is off by default and only exists for development.

When you are caught, the game finally shows you the board: a map tracing where
you and the monster each actually went, faint at the start of the run and bright
at the moment it caught you. It is the one time the game is willing to be looked
at, and it is usually where you find out that the thing you were sure was above
you had been circling below the whole time.

## Running it locally

ES modules need to be served over HTTP, so open it through a local server rather
than double-clicking the file:

```sh
npm run serve      # python3 -m http.server 8000
```

Then visit <http://localhost:8000/>.

## How the monster is rendered in sound

One continuous voice carries three independent channels of information:

| Cue | Meaning |
| --- | --- |
| Stereo position | Which side of you it is on. Hard left / hard right at the board edges. |
| Pitch | Its vertical offset. One octave up at the top of the board, one octave down at the bottom, `330 Hz` when level with you. |
| Volume | How close it is, scaled against the board diagonal. Never quite silent. |
| Tremolo | Inside 200 units it starts pulsing, faster and deeper the closer it gets. |

A dull, panned knock means you have backed into a wall. Getting pinned against
an edge is what actually kills you.

## Difficulty

The monster holds still for a 1.5s grace period so you can locate it, then
accelerates forever: `speed(t) = 60 + 2.75·t` units/sec against your constant
220. It also steers with lag rather than turning on a dime, which is what makes
juking work.

It starts far slower than you and out-runs you at **60 seconds**. Before that
you lose by misreading where it is, or by letting it pin you against an edge.
After it, raw speed is on its side and you are living on its turning circle
alone.

### What counts as a good score

| Score | What it means |
| --- | --- |
| ~11s | You did not move. |
| ~19s | About what running blindly in a straight line gets you. |
| 30s | Solid — you are reading the cues. |
| **60s** | A good run, and the moment the monster becomes faster than you. |
| 90s+ | You are surviving purely on out-turning something quicker than you. |

**A minute is the number to beat**, because that is where the game stops being
about navigation and starts being about reflexes.

### Balance notes

Tuning was driven by simulation rather than guesswork — a scripted evader with
adjustable reaction lag and positional noise, standing in for how coarsely a
human can read the cues by ear. What it showed:

- A player who stands still dies at 10.9s, and one who flees in a straight line
  dies at 18.5s, because fleeing straight runs you into a wall.
- The board had to grow from 1000×700 to 1200×850 to leave room to circle.
- Speed went from `100 + 8·t` to `60 + 2.75·t`. The original was a hard wall:
  simulated blind play piled up at 11–15s and almost nothing survived past 22s.

**A caveat on all of the above.** The simulated evader is a greedy 0.6s
lookahead over nine discrete inputs, and it consistently *understates* human
play — real players learn to bait the monster's steering lag, which the model
has no way to represent. An earlier tuning that the simulation put at ~58s for
strong play turned out to be comfortably beatable past 60s by hand. The numbers
below are a floor, not a ceiling.

Note also that the 60s crossover is not a hard cap. Being faster than you is not
the same as catching you: because the monster still steers with lag, a sharp
player can keep out-turning it well past the crossover. If runs ever need a
firmer ceiling, raising `turnLerp` (less steering lag) is the lever, not more
acceleration.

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

## Deployment

Served by GitHub Pages from `main` at the repo root — no build step, no CI.
Pushing to `main` republishes.

Two details worth remembering if this ever needs re-pointing:

- `CNAME` holds the custom domain. Keep it committed; without it in the repo,
  the domain setting can be dropped on a later push.
- The DNS record (`pitch-black` CNAME → `fhightower.github.io`, on Cloudflare)
  must be **DNS only, not proxied**. Behind Cloudflare's proxy, GitHub cannot
  complete the ACME challenge and certificate issuance hangs indefinitely. If
  the proxy is ever turned on, Cloudflare's SSL/TLS mode has to be Full or
  Full (strict) — "Flexible" plus Pages' enforced HTTPS is a redirect loop.
