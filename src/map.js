import { CONFIG } from './logic.js';

// Shared with the debug view so the two boards read as the same picture.
export const PLAYER_COLOR = '#4ade80';
export const MONSTER_COLOR = '#f87171';
const BOARD_BG = '#0b0b0f';
const BOARD_EDGE = '#2a2a32';

// The age ramp. A curve above 1 holds the early run down near the floor and
// spends most of the range on the last few seconds, so the moment it closed on
// you is the part that actually reads.
const TRAIL_FLOOR = 0.05;
const TRAIL_CURVE = 2.2;
const TRAIL_WIDTH_MIN = 1;
const TRAIL_WIDTH_MAX = 3;
// Segments are stroked in bands rather than one at a time. A per-segment stroke
// composites twice at every joint, which speckles the faint end of the trail;
// a band is one continuous path, so it only doubles up at the seams.
const TRAIL_BANDS = 40;

/** Board units -> canvas pixels. Pure, so it is testable without a canvas. */
export function projectToCanvas(point, board, width, height) {
  return { x: (point.x / board.w) * width, y: (point.y / board.h) * height };
}

/** Canvas height that matches the board's aspect ratio at a given width. */
export function canvasHeightFor(width, board = CONFIG.board) {
  return Math.round(width * (board.h / board.w));
}

function paintBoard(ctx, width, height) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = BOARD_BG;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = BOARD_EDGE;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
}

/**
 * How old a segment looks: 0 at the first sample, 1 at the last. Pure, so the
 * shape of the fade is testable without a canvas.
 */
export function trailAge(index, total) {
  if (total < 2) return 1;
  return Math.min(1, Math.max(0, index / (total - 1)));
}

/** Opacity for a segment at a given age. */
export function trailAlpha(age) {
  return TRAIL_FLOOR + (1 - TRAIL_FLOOR) * Math.pow(age, TRAIL_CURVE);
}

/** Line weight for a segment at a given age — thin history, heavy present. */
export function trailWidth(age) {
  return TRAIL_WIDTH_MIN + (TRAIL_WIDTH_MAX - TRAIL_WIDTH_MIN) * Math.pow(age, TRAIL_CURVE);
}

/** How many samples of a trail to draw, given a replay position. */
export function trailCount(points, upTo = Infinity) {
  if (!points || points.length === 0) return 0;
  return Math.max(1, Math.min(points.length, Math.floor(upTo)));
}

/**
 * The end-of-run reveal: where you both actually went.
 *
 * Each path is stroked segment by segment with a rising alpha, so the faint
 * end is the start of the run and the bright end is the moment you were
 * caught. That is the only cue for which way time ran.
 *
 * `upTo` draws only the first N samples, which is what the replay animates.
 * The alpha ramp stays anchored to the full trail length either way, so a
 * paused replay looks exactly like the finished map does at that point.
 */
export function drawPathMap(canvas, trail, upTo = Infinity, cfg = CONFIG) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  paintBoard(ctx, width, height);

  const monsterCount = trailCount(trail.monster, upTo);
  const playerCount = trailCount(trail.player, upTo);

  // Monster underneath, so the player's line stays readable where they cross.
  strokeTrail(ctx, trail.monster, MONSTER_COLOR, width, height, cfg, monsterCount);
  strokeTrail(ctx, trail.player, PLAYER_COLOR, width, height, cfg, playerCount);

  endpoints(ctx, trail.monster, MONSTER_COLOR, width, height, cfg, monsterCount);
  endpoints(ctx, trail.player, PLAYER_COLOR, width, height, cfg, playerCount);

  // Ring the spot where it caught you — only once the replay has got there.
  const last = playerCount === trail.player?.length ? trail.player[playerCount - 1] : null;
  if (last) {
    const p = projectToCanvas(last, cfg.board, width, height);
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#f8f7f4';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function strokeTrail(ctx, points, color, width, height, cfg, count = points?.length ?? 0) {
  if (!points || count < 2) return;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const segments = count - 1;
  const bands = Math.min(TRAIL_BANDS, segments);
  for (let b = 0; b < bands; b++) {
    // Bands share their boundary vertex, so the path stays unbroken.
    const first = 1 + Math.floor((segments * b) / bands);
    const last = Math.floor((segments * (b + 1)) / bands);
    if (last < first) continue;

    const age = trailAge((first + last) / 2, points.length);
    ctx.globalAlpha = trailAlpha(age);
    ctx.lineWidth = trailWidth(age);

    const head = projectToCanvas(points[first - 1], cfg.board, width, height);
    ctx.beginPath();
    ctx.moveTo(head.x, head.y);
    for (let i = first; i <= last; i++) {
      const p = projectToCanvas(points[i], cfg.board, width, height);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Hollow ring where it began, solid dot at the head of the drawn path. */
function endpoints(ctx, points, color, width, height, cfg, count = points?.length ?? 0) {
  if (!points || count === 0) return;
  const start = projectToCanvas(points[0], cfg.board, width, height);
  const end = projectToCanvas(points[count - 1], cfg.board, width, height);

  // Kept near the trail's floor so the start marker fades with the path it begins.
  ctx.globalAlpha = 0.3;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(start.x, start.y, 4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(end.x, end.y, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

/** The live debug board, drawn during play when the debug view is toggled on. */
export function drawLiveBoard(canvas, state, cfg = CONFIG) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  paintBoard(ctx, width, height);

  const box = (o, size, color) => {
    const p = projectToCanvas(o, cfg.board, width, height);
    const s = (size / cfg.board.w) * width;
    ctx.fillStyle = color;
    ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
  };
  box(state.player, cfg.player.size, PLAYER_COLOR);
  box(state.monster, cfg.monster.size, MONSTER_COLOR);
}
