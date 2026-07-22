import {
  CONFIG,
  createState,
  step,
  panFor,
  freqFor,
  gainFor,
  tremoloFor,
  monsterDistance,
} from './logic.js';
import { AudioEngine } from './audio.js';

const COUNTDOWN = 1.8; // seconds of "3 . 2 . 1 . go" before the clock starts
const BUMP_COOLDOWN = 0.25; // seconds between wall thuds, so scraping isn't a buzzsaw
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
  debug: document.getElementById('debug'),
};

const engine = new AudioEngine();
const held = { up: false, down: false, left: false, right: false };

let mode = 'menu'; // menu | countdown | playing | dead
let state = null;
let countdown = 0;
let bumpTimer = 0;
let paused = false;
let lastFrame = 0;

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

  const score = state.t;
  const previous = Number(localStorage.getItem(BEST_KEY)) || 0;
  if (score > previous) localStorage.setItem(BEST_KEY, String(score));
  const best = Math.max(score, previous);

  el.final.textContent = score.toFixed(1);
  el.best.textContent =
    score > previous ? `new best` : `best ${best.toFixed(1)}`;
  el.hud.hidden = true;
  el.over.hidden = false;
}

// --- frame loop ---

function frame(now) {
  requestAnimationFrame(frame);

  const dt = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;
  if (paused || mode === 'menu' || mode === 'dead') return;

  if (mode === 'countdown') {
    countdown -= dt;
    // The monster is already audible here, so you get a moment to locate it.
    driveAudio(state);
    el.time.textContent = countdown > 0 ? String(Math.ceil(countdown / 0.6)) : '0.0';
    if (countdown <= 0) {
      mode = 'playing';
      el.timeLabel.textContent = 'seconds alive';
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

    if (wasAlive && !state.alive) {
      endRun();
      return;
    }
  }

  if (!el.debug.hidden) draw(state);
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

// --- debug view (off by default; the game is meant to be played blind) ---

function draw(s) {
  const ctx = el.debug.getContext('2d');
  const scale = el.debug.width / CONFIG.board.w;
  ctx.fillStyle = '#0b0b0f';
  ctx.fillRect(0, 0, el.debug.width, el.debug.height);
  ctx.strokeStyle = '#333';
  ctx.strokeRect(0.5, 0.5, el.debug.width - 1, el.debug.height - 1);

  const box = (o, size, color) => {
    ctx.fillStyle = color;
    ctx.fillRect((o.x - size / 2) * scale, (o.y - size / 2) * scale, size * scale, size * scale);
  };
  box(s.player, CONFIG.player.size, '#4ade80');
  box(s.monster, CONFIG.monster.size, '#f87171');
}

// --- boot ---

const best = Number(localStorage.getItem(BEST_KEY)) || 0;
if (best > 0) el.best.textContent = `best ${best.toFixed(1)}`;
el.debug.height = Math.round(el.debug.width * (CONFIG.board.h / CONFIG.board.w));
requestAnimationFrame(frame);
