import { CONFIG } from './logic.js';

// Shared with the debug view so the two boards read as the same picture.
export const PLAYER_COLOR = '#4ade80';
export const MONSTER_COLOR = '#f87171';
const BOARD_BG = '#0b0b0f';
const BOARD_EDGE = '#2a2a32';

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
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < count; i++) {
    const a = projectToCanvas(points[i - 1], cfg.board, width, height);
    const b = projectToCanvas(points[i], cfg.board, width, height);
    ctx.globalAlpha = 0.12 + 0.88 * (i / (points.length - 1));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Hollow ring where it began, solid dot at the head of the drawn path. */
function endpoints(ctx, points, color, width, height, cfg, count = points?.length ?? 0) {
  if (!points || count === 0) return;
  const start = projectToCanvas(points[0], cfg.board, width, height);
  const end = projectToCanvas(points[count - 1], cfg.board, width, height);

  ctx.globalAlpha = 0.55;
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
