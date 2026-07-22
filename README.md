# Pitch Black

A chase game with no picture. You are a square on a rectangular board, something
is hunting you, and the only way to know where it is is to listen.

Your score is how many seconds you stay alive.

## Play

ES modules need to be served over HTTP, so open it through a local server rather
than double-clicking the file:

```sh
npm run serve      # python3 -m http.server 8000
```

Then visit <http://localhost:8000/>. **Headphones are required** — the whole game
is in the stereo field.

Move with `WASD` or the arrow keys. Press `` ` `` to toggle a debug view that
draws the real board; it is off by default and only exists for development.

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
accelerates forever: `speed(t) = 60 + 2·t` units/sec against your constant 220.
It also steers with lag rather than turning on a dime, which is what makes
juking work.

Because it accelerates without a cap, every run ends. It starts far slower than
you and only out-runs you at **81 seconds**, so the game is not a footrace — you
lose by misreading where it is, or by letting it pin you against an edge, long
before it is physically faster than you.

### What counts as a good score

| Score | What it means |
| --- | --- |
| ~11s | You did not move. |
| ~20s | About what running blindly in a straight line gets you. |
| 30s | Solid. Roughly the median for a player who reads the cues well. |
| **60s** | A good run. ~10% of strong simulated runs reach it. |
| 75s+ | Excellent — near the top of anything the simulation produced. |
| 81s+ | The monster is now faster than you. Pure jinking from here. |

**A minute is a good score.** Under a slower monster the early game is much more
forgiving, so the difficulty is now about sustained accurate listening rather
than surviving one early rush.

### Balance notes

These numbers came from simulation rather than guesswork (`npm test` covers the
mechanics; the tuning sweep itself was a throwaway script). What it showed:

- A player who stands still dies at 11.3s, and one who flees in a straight line
  dies at 19.6s, because fleeing straight runs you into a wall.
- The board had to grow from 1000×700 to 1200×850 to leave room to circle.
- Speed was retuned from `100 + 8·t` down to `60 + 2·t` to move a good run from
  ~20s up to ~60s. The earlier, faster settings produced a hard wall: simulated
  blind play piled up at 11–15s and essentially nothing survived past 22s.
- At the current settings, strong simulated play medians ~31s, reaches ~58s at
  the 90th percentile, and tops out near 73s.
- The trade-off of the slower monster is that the acceleration crossover moved
  out to 81s, past where most runs end. The ramp is now a slow squeeze you feel
  as steadily less room to manoeuvre, rather than a moment where it overtakes
  you.

## Layout

```
index.html            text chrome only; no board is ever drawn
src/logic.js          pure state stepping + the audio mapping curves
src/audio.js          the Web Audio graph
src/main.js           frame loop, input, DOM
test/logic.test.js    unit tests for the mechanics and the mappings
```

`logic.js` deliberately touches neither the DOM nor Web Audio, so the physics
and the pan/pitch/gain curves are testable in plain node:

```sh
npm test
```
