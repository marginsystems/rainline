import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOWN } from '../../../sim/world/town.ts';
import { crossingBands, pedestrianIndicator } from './town-crossing-paint.ts';

test('continental stripes repeat across the lanes, with optional transverse borders connecting them', () => {
  const half = 6.5;
  const plain = crossingBands(half, false);
  const ladder = crossingBands(half, true);
  assert.ok(plain.length > 10);
  assert.ok(plain.every((band) => band.along === 0 && band.length === TOWN.crossWidth && Math.abs(band.lateral) + band.width / 2 < half));
  assert.ok(Math.abs(plain.reduce((sum, band) => sum + band.lateral, 0)) < 1e-8);
  assert.equal(ladder.length, plain.length + 2);
  assert.ok(ladder.slice(-2).every((band) => band.width > 2 * half - 1 && band.length < 0.3));
});

test('walk, clearance countdown, and steady hand are mutually consistent', () => {
  assert.deepEqual(pedestrianIndicator({ phase: 'walk', remaining: 5 }), { walk: true, stop: false, countdown: 0 });
  assert.deepEqual(pedestrianIndicator({ phase: 'clear', remaining: 3.9 }), { walk: false, stop: true, countdown: 4 });
  const flashing = pedestrianIndicator({ phase: 'clear', remaining: 3.6 });
  assert.deepEqual(flashing, { walk: false, stop: false, countdown: 4 });
  assert.deepEqual(pedestrianIndicator({ phase: 'green', remaining: 4 }), { walk: false, stop: true, countdown: 0 });
});
