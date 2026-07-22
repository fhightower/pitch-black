import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIG,
  AUDIO_MAP,
  createState,
  step,
  overlaps,
  monsterDistance,
  panFor,
  freqFor,
  gainFor,
  tremoloFor,
} from '../src/logic.js';

const NONE = { up: false, down: false, left: false, right: false };
const input = (over) => ({ ...NONE, ...over });

/** Run n frames of dt seconds so tests can reach the post-grace phase. */
function advance(state, seconds, keys = NONE, dt = 1 / 60) {
  let s = state;
  for (let i = 0; i < Math.round(seconds / dt); i++) s = step(s, dt, keys);
  return s;
}

const DT = 0.04; // under CONFIG.maxStep, so nothing gets clamped

test('player moves at the configured speed', () => {
  const s0 = createState(0);
  const s1 = step(s0, DT, input({ right: true }));
  assert.ok(Math.abs(s1.player.x - s0.player.x - CONFIG.player.speed * DT) < 1e-9);
  assert.equal(s1.player.y, s0.player.y);
});

test('diagonal movement is normalized, not faster', () => {
  const s0 = createState(0);
  const s1 = step(s0, DT, input({ right: true, down: true }));
  const travelled = Math.hypot(s1.player.x - s0.player.x, s1.player.y - s0.player.y);
  assert.ok(Math.abs(travelled - CONFIG.player.speed * DT) < 1e-9);
});

test('player is clamped to the board and the wall reports a bump', () => {
  const s = advance(createState(0), 6, input({ left: true }));
  assert.equal(s.player.x, CONFIG.player.size / 2);
  assert.equal(s.bump, 'left');
});

test('no bump is reported while moving in open space', () => {
  const s = step(createState(0), 0.1, input({ right: true }));
  assert.equal(s.bump, null);
});

test('monster holds still during the grace period', () => {
  const s0 = createState(0);
  const s1 = advance(s0, CONFIG.gracePeriod - 0.2);
  assert.deepEqual(
    { x: s1.monster.x, y: s1.monster.y },
    { x: s0.monster.x, y: s0.monster.y },
  );
});

test('monster closes on the player once the grace period ends', () => {
  const s0 = createState(0);
  const before = monsterDistance(s0);
  const after = monsterDistance(advance(s0, CONFIG.gracePeriod + 1));
  assert.ok(after < before, `${after} should be less than ${before}`);
});

test('monster gets faster the longer the run lasts', () => {
  // Compare speed over a fixed window early vs late, with the player parked.
  const speedAt = (seconds) => {
    const s = advance(createState(0), seconds);
    return Math.hypot(s.monster.vx, s.monster.vy);
  };
  assert.ok(speedAt(12) > speedAt(4));
});

test('a stationary player is eventually caught', () => {
  const s = advance(createState(0), 60);
  assert.equal(s.alive, false);
});

test('a dead state is frozen', () => {
  const dead = { ...createState(0), alive: false };
  assert.equal(step(dead, 0.1, input({ right: true })), dead);
});

test('a huge dt cannot teleport anyone through the board', () => {
  const s0 = createState(0);
  const s1 = step(s0, 10, input({ right: true }));
  assert.equal(s1.player.x - s0.player.x, CONFIG.player.speed * CONFIG.maxStep);
});

test('overlap needs both axes', () => {
  assert.equal(overlaps({ x: 0, y: 0 }, 10, { x: 4, y: 4 }, 10), true);
  assert.equal(overlaps({ x: 0, y: 0 }, 10, { x: 40, y: 4 }, 10), false);
  assert.equal(overlaps({ x: 0, y: 0 }, 10, { x: 4, y: 40 }, 10), false);
});

// --- audio mapping ---

const at = (mx, my) => ({
  player: { x: CONFIG.board.w / 2, y: CONFIG.board.h / 2 },
  monster: { x: mx, y: my },
});

test('pan follows the horizontal axis and saturates at the edges', () => {
  const { w, h } = CONFIG.board;
  assert.ok(panFor(at(w - 1, h / 2)) > 0.9);
  assert.ok(panFor(at(1, h / 2)) < -0.9);
  assert.equal(panFor(at(w / 2, h / 2)), 0);
  assert.ok(Math.abs(panFor(at(w * 3, h / 2))) <= 1);
});

test('pitch rises above the player and falls below', () => {
  const { w, h } = CONFIG.board;
  assert.ok(freqFor(at(w / 2, 0)) > AUDIO_MAP.baseFreq);
  assert.ok(freqFor(at(w / 2, h)) < AUDIO_MAP.baseFreq);
  assert.equal(freqFor(at(w / 2, h / 2)), AUDIO_MAP.baseFreq);
});

test('pitch swings exactly one octave at the board edges', () => {
  const { w, h } = CONFIG.board;
  assert.ok(Math.abs(freqFor(at(w / 2, 0)) - AUDIO_MAP.baseFreq * 2) < 1e-9);
  assert.ok(Math.abs(freqFor(at(w / 2, h)) - AUDIO_MAP.baseFreq / 2) < 1e-9);
});

test('gain rises as the monster closes and never hits silence', () => {
  assert.ok(gainFor(0) > gainFor(300));
  assert.ok(gainFor(300) > gainFor(900));
  assert.ok(Math.abs(gainFor(0) - AUDIO_MAP.maxGain) < 1e-9);
  assert.ok(gainFor(1e6) >= AUDIO_MAP.minGain);
});

test('tremolo is dormant outside the panic radius', () => {
  assert.equal(tremoloFor(AUDIO_MAP.panicRadius).depth, 0);
  assert.equal(tremoloFor(AUDIO_MAP.panicRadius + 500).depth, 0);
});

test('tremolo deepens and quickens inside the panic radius', () => {
  const far = tremoloFor(AUDIO_MAP.panicRadius * 0.75);
  const near = tremoloFor(AUDIO_MAP.panicRadius * 0.1);
  assert.ok(near.depth > far.depth);
  assert.ok(near.rate > far.rate);
  assert.ok(tremoloFor(0).depth <= 1);
  assert.ok(tremoloFor(0).rate <= AUDIO_MAP.panicMaxRate);
});
