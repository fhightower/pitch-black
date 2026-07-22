import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/logic.js';
import { projectToCanvas, canvasHeightFor } from '../src/map.js';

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
