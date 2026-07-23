import {
  createState,
  step,
  panFor,
  freqFor,
  gainFor,
  tremoloFor,
  monsterDistance,
} from './logic.js';
import { AudioEngine } from './audio.js';
import { drawLiveBoard, drawPathMap, canvasHeightFor } from './map.js';

const COUNTDOWN = 1.8; // seconds of "3 . 2 . 1 . go" before the clock starts
const BUMP_COOLDOWN = 0.25; // seconds between wall thuds, so scraping isn't a buzzsaw
const TRAIL_INTERVAL = 0.04; // 25Hz is plenty for a smooth line, and keeps the arrays small
const REPLAY_RATE = 5; // faster than life; watching a 60s run back in real time is a chore
const BEST_KEY = 'pitchBlack.best';

const el = {
  start: document.getElementById('start'),
  startBtn: document.getElementById('startBtn'),
  hud: document.getElementById('hud'),
  time: document.getElementById('time'),
  timeLabel: document.getElementById('timeLabel'),
  over: document.getElementById('over'),
  final: document.getElementById('final'),
  best: document.getElementById('best'),
  againBtn: document.getElementById('againBtn'),
  replayBtn: document.getElementById('replayBtn'),
  debug: document.getElementById('debug'),
  map: document.getElementById('map'),
};

const engine = new AudioEngine();
const held = { up: false, down: false, left: false, right: false };

let mode = 'menu'; // menu | countdown | playing | dead
let state = null;
let countdown = 0;
let bumpTimer = 0;
let paused = false;
let lastFrame = 0;
let trail = { player: [], monster: [] };
let trailTimer = 0;
let debugUsed = false; // seeing the board once taints the whole run, not just the moment
let replayAt = 0; // position in the trail arrays, in samples
let replaying = false;

// --- input ---

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};

addEventListener('keydown', (e) => {
  if (e.repeat) return;
  resumeRun();
  const dir = KEYMAP[e.code];
  if (dir) {
    held[dir] = true;
    e.preventDefault();
    return;
  }
  if (e.code === 'Backquote') {
    el.debug.hidden = !el.debug.hidden;
    if (!el.debug.hidden) debugUsed = true;
    e.preventDefault();
    return;
  }
  if ((e.code === 'Enter' || e.code === 'Space') && (mode === 'menu' || mode === 'dead')) {
    beginRun();
    e.preventDefault();
  }
});

addEventListener('keyup', (e) => {
  const dir = KEYMAP[e.code];
  if (dir) {
    held[dir] = false;
    e.preventDefault();
  }
});

el.startBtn.addEventListener('click', beginRun);
el.againBtn.addEventListener('click', beginRun);
el.replayBtn.addEventListener('click', startReplay);

// Losing while tabbed away would be unfair, and nobody wants the monster
// droning at an empty room.
function pauseRun() {
  if (paused || (mode !== 'playing' && mode !== 'countdown')) return;
  paused = true;
  engine.silenceMonster();
  engine.suspend();
}

function resumeRun() {
  if (!paused) return;
  paused = false;
  lastFrame = performance.now(); // don't bank the time spent away as one huge frame
  engine.resume();
}

// A hidden tab stops firing rAF entirely, so visibilitychange is the event that
// actually matters; blur/focus only cover the "another window is on top" case.
// Any keypress also resumes, so a missed focus event can't strand the game.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseRun();
  else resumeRun();
});
addEventListener('blur', pauseRun);
addEventListener('focus', resumeRun);

// --- run lifecycle ---

function beginRun() {
  engine.start();
  engine.resume();

  state = createState(Math.floor(Math.random() * 4));
  countdown = COUNTDOWN;
  mode = 'countdown';
  bumpTimer = 0;
  paused = false;
  trail = { player: [], monster: [] };
  trailTimer = 0;
  debugUsed = !el.debug.hidden; // left open from the last run, so this one starts tainted
  replaying = false;

  engine.beep(660, { delay: 0.0 });
  engine.beep(660, { delay: 0.6 });
  engine.beep(660, { delay: 1.2 });
  engine.beep(990, { delay: 1.8, duration: 0.2, level: 0.35 });

  el.start.hidden = true;
  el.over.hidden = true;
  el.hud.hidden = false;
  el.timeLabel.textContent = 'listen';
  lastFrame = performance.now();
}

function endRun() {
  mode = 'dead';
  engine.silenceMonster();
  engine.death();

  recordTrail(); // the catch itself, so the two lines meet on the map
  startReplay();

  const score = state.t;
  const previous = Number(localStorage.getItem(BEST_KEY)) || 0;
  // A run with the board visible isn't the game everyone else is playing, so it
  // never touches the best score.
  const counts = !debugUsed;
  if (counts && score > previous) localStorage.setItem(BEST_KEY, String(score));

  el.final.textContent = score.toFixed(1);
  el.best.textContent = !counts
    ? `debug run, not recorded`
    : score > previous
      ? `new best`
      : `best ${previous.toFixed(1)}`;
  el.hud.hidden = true;
  el.over.hidden = false;
}

// --- replay ---

/**
 * Walk the recorded trails back onto the map. A run shorter than two samples
 * has nothing to animate, so it just lands on the finished map.
 */
function startReplay() {
  const total = trail.player.length;
  if (total < 2) {
    replaying = false;
    drawPathMap(el.map, trail);
    return;
  }
  replayAt = 1;
  replaying = true;
  drawPathMap(el.map, trail, replayAt);
}

function advanceReplay(dt) {
  if (!replaying) return;
  const total = trail.player.length;
  replayAt += (dt * REPLAY_RATE) / TRAIL_INTERVAL;
  if (replayAt >= total) {
    replayAt = total;
    replaying = false; // settle on the full map and stay there
  }
  drawPathMap(el.map, trail, replayAt);
}

// --- frame loop ---

function frame(now) {
  requestAnimationFrame(frame);

  const dt = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;
  if (mode === 'dead') {
    advanceReplay(dt);
    return;
  }
  if (paused || mode === 'menu') return;

  if (mode === 'countdown') {
    countdown -= dt;
    // The monster is already audible here, so you get a moment to locate it.
    driveAudio(state);
    el.time.textContent = countdown > 0 ? String(Math.ceil(countdown / 0.6)) : '0.0';
    if (countdown <= 0) {
      mode = 'playing';
      el.timeLabel.textContent = 'seconds alive';
      recordTrail(); // anchor both paths at their starting positions
    }
  } else {
    const next = step(state, dt, held);
    const wasAlive = state.alive;
    state = next;

    bumpTimer -= dt;
    if (state.bump && bumpTimer <= 0) {
      bumpTimer = BUMP_COOLDOWN;
      engine.thud(state.bump === 'left' ? -0.9 : state.bump === 'right' ? 0.9 : 0);
    }

    driveAudio(state);
    el.time.textContent = state.t.toFixed(1);

    trailTimer -= dt;
    if (trailTimer <= 0) {
      trailTimer = TRAIL_INTERVAL;
      recordTrail();
    }

    if (wasAlive && !state.alive) {
      endRun();
      return;
    }
  }

  if (!el.debug.hidden) drawLiveBoard(el.debug, state);
}

function recordTrail() {
  trail.player.push({ x: state.player.x, y: state.player.y });
  trail.monster.push({ x: state.monster.x, y: state.monster.y });
}

function driveAudio(s) {
  const distance = monsterDistance(s);
  engine.updateMonster({
    pan: panFor(s),
    freq: freqFor(s),
    gain: gainFor(distance),
    tremolo: tremoloFor(distance),
  });
}

// --- boot ---

const best = Number(localStorage.getItem(BEST_KEY)) || 0;
if (best > 0) el.best.textContent = `best ${best.toFixed(1)}`;
el.debug.height = canvasHeightFor(el.debug.width);
el.map.height = canvasHeightFor(el.map.width);
requestAnimationFrame(frame);
