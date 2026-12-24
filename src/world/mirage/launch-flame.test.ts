import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMirageUniforms } from './finish.ts';
import { buildFlame, FLAME, flameLength, splashShare } from './launch-flame.ts';

test('the flame grows with the thrust and a landing burn is much shorter than a launch', () => {
  assert.equal(flameLength(0, 1), 0);
  assert.equal(flameLength(1, 1), FLAME.long);
  assert.equal(flameLength(1, 0), FLAME.short);
  assert.ok(flameLength(0.2, 1) < flameLength(0.4, 1));
});

test('fire spreads over the platform only while the flame reaches it', () => {
  assert.equal(splashShare(FLAME.long + 1, FLAME.long), 0);
  assert.ok(splashShare(2, FLAME.long) > 0.95);
});

test('the fire is white, yellow and orange, never blue or purple', () => {
  for (const [red, green, blue] of [FLAME.edge, FLAME.core, FLAME.knot, FLAME.halo.colour, FLAME.halo.pale, FLAME.splash.colour]) assert.ok(red > green && green > blue);
});

test('the glow round the flame and the fire on the platform stay far weaker than the flame, so the picture keeps its detail', () => {
  const { halo, splash, core } = FLAME;
  assert.ok(halo.gain < 0.5 && splash.gain < core[0] / 8);
  assert.ok(halo.gain * halo.wide < 0.04);
});

test('a cold engine draws nothing', () => {
  const flame = buildFlame(createMirageUniforms(), 17, 0);
  flame.show({ thrust: 0, full: 1, clock: 0, gap: 2 });
  assert.equal(flame.mesh.visible, false);
  flame.show({ thrust: 0.5, full: 1, clock: 0, gap: 2 });
  assert.equal(flame.mesh.visible, true);
});
