import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/logic.js';
import {
  projectToCanvas,
  canvasHeightFor,
  trailCount,
  trailAge,
  trailAlpha,
  trailWidth,
} from '../src/map.js';

const BOARD = CONFIG.board;

test('board origin maps to the canvas origin', () => {
  assert.deepEqual(projectToCanvas({ x: 0, y: 0 }, BOARD, 480, 340), { x: 0, y: 0 });
});

test('board centre maps to the canvas centre', () => {
  const p = projectToCanvas({ x: BOARD.w / 2, y: BOARD.h / 2 }, BOARD, 480, 340);
  assert.deepEqual(p, { x: 240, y: 170 });
});

test('the far corner maps to the far corner', () => {
  assert.deepEqual(projectToCanvas({ x: BOARD.w, y: BOARD.h }, BOARD, 480, 340), {
    x: 480,
    y: 340,
  });
});

test('projection is independent per axis', () => {
  // A point on the left edge stays on the left edge regardless of its height.
  const top = projectToCanvas({ x: 0, y: 10 }, BOARD, 480, 340);
  const bottom = projectToCanvas({ x: 0, y: BOARD.h - 10 }, BOARD, 480, 340);
  assert.equal(top.x, 0);
  assert.equal(bottom.x, 0);
  assert.ok(bottom.y > top.y);
});

test('canvas height preserves the board aspect ratio', () => {
  const width = 480;
  const height = canvasHeightFor(width, BOARD);
  const boardRatio = BOARD.h / BOARD.w;
  assert.ok(Math.abs(height / width - boardRatio) < 0.005);
});

test('a replay position draws that many samples', () => {
  const points = [0, 1, 2, 3, 4].map((i) => ({ x: i, y: i }));
  assert.equal(trailCount(points, 3), 3);
  assert.equal(trailCount(points, 3.9), 3); // partial samples do not appear early
});

test('age runs from the first sample to the last', () => {
  assert.equal(trailAge(0, 5), 0);
  assert.equal(trailAge(4, 5), 1);
  assert.equal(trailAge(2, 5), 0.5);
  assert.equal(trailAge(0, 1), 1); // a one-sample trail is all present, no history
});

test('the trail is nearly invisible at the start and full strength at the end', () => {
  assert.ok(trailAlpha(0) < 0.1);
  assert.equal(trailAlpha(1), 1);
});

test('the fade spends most of its range on the recent end', () => {
  // Half way through the run the line is still much closer to invisible than
  // to full strength — that is what makes the last seconds stand out.
  assert.ok(trailAlpha(0.5) < 0.3);
  assert.ok(trailAlpha(0.9) > 0.7);
});

test('the trail thickens as it ages', () => {
  assert.ok(trailWidth(1) > trailWidth(0.5));
  assert.ok(trailWidth(0.5) > trailWidth(0));
});

test('a replay position never runs off either end of the trail', () => {
  const points = [0, 1, 2].map((i) => ({ x: i, y: i }));
  assert.equal(trailCount(points, 99), 3);
  assert.equal(trailCount(points, 0), 1); // always something on screen
  assert.equal(trailCount(points), 3); // no position given means the finished map
  assert.equal(trailCount([], 5), 0);
});
