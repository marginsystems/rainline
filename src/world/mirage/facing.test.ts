import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apart, createStepper, FACING, unseen } from './facing.ts';

const north = { x: 0, z: 0, yaw: 0, detail: 1 };

test('things ahead and close by count as seen, things behind do not', () => {
  assert.equal(unseen(north, 0, 80, 1), false);
  assert.equal(unseen(north, 60, 60, 1), false);
  assert.equal(unseen(north, 0, -80, 1), true);
  assert.equal(unseen(north, 0, -FACING.clear, 1), false);
  assert.equal(unseen({ x: 0, z: 0, yaw: Math.PI / 2, detail: 1 }, 80, 0, 1), false);
  assert.equal(unseen({ x: 0, z: 0, yaw: Math.PI / 2, detail: 1 }, -80, 0, 1), true);
});

test('a wide thing beside the view still counts as seen', () => {
  assert.equal(unseen(north, 60, 2, 1), true);
  assert.equal(unseen(north, 60, 2, 30), false);
});

test('detail is chosen again only after a move or a turn', () => {
  const stepped = createStepper(5);
  assert.equal(stepped(north), true);
  assert.equal(stepped({ x: 1, z: 1, yaw: 0.02, detail: 1 }), false);
  assert.equal(stepped({ x: 0, z: 6, yaw: 0, detail: 1 }), true);
  assert.equal(stepped({ x: 0, z: 6, yaw: FACING.turn * 1.5, detail: 1 }), true);
  assert.equal(stepped({ x: 0, z: 6, yaw: FACING.turn * 1.5 + Math.PI * 2, detail: 1 }), false);
});

test('a slower machine sees everything as farther away and picks again at once', () => {
  const slow = { ...north, detail: 0.5 }, stepped = createStepper(5);
  assert.equal(apart(north, 30, 40), 50);
  assert.equal(apart(slow, 30, 40), 100);
  assert.equal(stepped(north), true);
  assert.equal(stepped(slow), true);
  assert.equal(stepped(slow), false);
});
