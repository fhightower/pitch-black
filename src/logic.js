// Pure game logic and audio-parameter mapping.
//
// Nothing in this file touches the DOM or Web Audio, so the physics and the
// pan/pitch/gain curves can be exercised in plain node. Everything that makes
// noise or draws pixels lives in audio.js / main.js.

// Tuned so the monster's speed crosses the player's at ~60s: long enough for a
// good run to feel like an achievement, but with a hard ceiling that stops the
// late game dragging on once you have the cues figured out.
export const CONFIG = {
  board: { w: 1200, h: 850 },
  player: { size: 24, speed: 220 },
  monster: {
    size: 28,
    baseSpeed: 60, // u/s at the moment the grace period ends
    accel: 2.75, // extra u/s for every second the player survives
    turnLerp: 3.5, // how fast velocity swings toward the player (1/s)
  },
  gracePeriod: 1.5, // seconds the monster holds still so you can locate it
  maxStep: 0.05, // dt clamp, so a backgrounded tab can't teleport anyone
};

export const AUDIO_MAP = {
  baseFreq: 330, // pitch when the monster is level with the player
  octaves: 1, // pitch swing at the top / bottom of the board
  maxGain: 0.5,
  minGain: 0.02, // never fully silent, so you always know it's out there
  falloffExp: 1.8,
  panicRadius: 200, // distance at which the tremolo kicks in
  panicMinRate: 4, // Hz
  panicMaxRate: 16, // Hz
  panicMaxDepth: 0.85,
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Player starts in the middle, monster in one of the four corners.
 * The corner is a parameter rather than a random pick so tests stay
 * deterministic; main.js is the one that rolls the die.
 */
export function createState(corner = 0, cfg = CONFIG) {
  const inset = cfg.monster.size;
  const left = corner === 0 || corner === 2;
  const top = corner === 0 || corner === 1;
  return {
    t: 0,
    alive: true,
    bump: null,
    player: { x: cfg.board.w / 2, y: cfg.board.h / 2 },
    monster: {
      x: left ? inset : cfg.board.w - inset,
      y: top ? inset : cfg.board.h - inset,
      vx: 0,
      vy: 0,
    },
  };
}

/**
 * Advance the world by dt seconds. Returns a new state; the input is untouched.
 * `input` is `{up, down, left, right}` booleans.
 */
export function step(state, dt, input, cfg = CONFIG) {
  if (!state.alive) return state;

  const h = clamp(dt, 0, cfg.maxStep);
  const t = state.t + h;

  // --- player ---
  let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }

  const pHalf = cfg.player.size / 2;
  const wantX = state.player.x + dx * cfg.player.speed * h;
  const wantY = state.player.y + dy * cfg.player.speed * h;
  const px = clamp(wantX, pHalf, cfg.board.w - pHalf);
  const py = clamp(wantY, pHalf, cfg.board.h - pHalf);

  // A wall bump is "you asked to go there and the board said no".
  let bump = null;
  if (px !== wantX) bump = dx < 0 ? 'left' : 'right';
  else if (py !== wantY) bump = dy < 0 ? 'top' : 'bottom';

  // --- monster ---
  let { x: mx, y: my, vx: mvx, vy: mvy } = state.monster;
  if (t > cfg.gracePeriod) {
    const toX = px - mx;
    const toY = py - my;
    const dist = Math.hypot(toX, toY) || 1;
    const speed = cfg.monster.baseSpeed + cfg.monster.accel * (t - cfg.gracePeriod);

    // Steering lag: velocity chases the ideal pursuit vector instead of
    // snapping to it, which is what makes juking work.
    const k = 1 - Math.exp(-cfg.monster.turnLerp * h); // frame-rate independent
    mvx += ((toX / dist) * speed - mvx) * k;
    mvy += ((toY / dist) * speed - mvy) * k;

    const mHalf = cfg.monster.size / 2;
    mx = clamp(mx + mvx * h, mHalf, cfg.board.w - mHalf);
    my = clamp(my + mvy * h, mHalf, cfg.board.h - mHalf);
  }

  const player = { x: px, y: py };
  const monster = { x: mx, y: my, vx: mvx, vy: mvy };

  return {
    t,
    alive: !overlaps(player, cfg.player.size, monster, cfg.monster.size),
    bump,
    player,
    monster,
  };
}

export function overlaps(a, aSize, b, bSize) {
  return (
    Math.abs(a.x - b.x) * 2 < aSize + bSize &&
    Math.abs(a.y - b.y) * 2 < aSize + bSize
  );
}

export function monsterDistance(state) {
  return Math.hypot(state.monster.x - state.player.x, state.monster.y - state.player.y);
}

/** Stereo position: -1 hard left, +1 hard right. */
export function panFor(state, cfg = CONFIG) {
  return clamp((state.monster.x - state.player.x) / (cfg.board.w / 2), -1, 1);
}

/**
 * Pitch carries the vertical axis. Screen y grows downward, so a negative
 * delta means the monster is above the player, which reads as a higher note.
 */
export function freqFor(state, cfg = CONFIG, map = AUDIO_MAP) {
  const n = clamp(-(state.monster.y - state.player.y) / (cfg.board.h / 2), -1, 1);
  return map.baseFreq * Math.pow(2, map.octaves * n);
}

/** Loudness carries distance, normalized against the board diagonal. */
export function gainFor(distance, cfg = CONFIG, map = AUDIO_MAP) {
  const maxD = Math.hypot(cfg.board.w, cfg.board.h);
  const n = clamp(1 - distance / maxD, 0, 1);
  return map.minGain + (map.maxGain - map.minGain) * Math.pow(n, map.falloffExp);
}

/** Parking-sensor pulse: faster and deeper the closer it gets. */
export function tremoloFor(distance, map = AUDIO_MAP) {
  if (distance >= map.panicRadius) return { depth: 0, rate: map.panicMinRate };
  const k = 1 - distance / map.panicRadius;
  return {
    depth: map.panicMaxDepth * k,
    rate: map.panicMinRate + (map.panicMaxRate - map.panicMinRate) * k,
  };
}
