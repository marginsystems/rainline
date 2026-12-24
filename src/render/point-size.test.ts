import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HELD_PIXELS, POINT_GLSL, POINT_SCALE, shrinkPoints } from './point-size.ts';

const LIGHTS = new URL('../world/mirage/', import.meta.url);

test('a point in a smaller picture is held at two pixels and gives no more light for it', () => {
  for (const part of ['drawn = pixels * uPointScale', `held = uPointScale < 1.0 ? max(drawn, ${HELD_PIXELS.toFixed(1)}) : drawn`, 'share = drawn / held;', 'gl_PointSize = held;', 'return share * share;']) assert.ok(POINT_GLSL.includes(part), part);
});

test('points are full size again after a smaller picture, even when drawing it fails', () => {
  assert.equal(POINT_SCALE.value, 1);
  assert.equal(shrinkPoints(0.5, () => POINT_SCALE.value), 0.5);
  assert.equal(POINT_SCALE.value, 1);
  assert.throws(() => shrinkPoints(0.5, () => { throw new Error('lost'); }), /lost/);
  assert.equal(POINT_SCALE.value, 1);
});

test('every light point on the coast takes its size from here, so the sea shows it as large as before', () => {
  const sources = readdirSync(LIGHTS).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts')).map((name) => [name, readFileSync(new URL(name, LIGHTS), 'utf8')] as const);
  assert.deepEqual(sources.filter(([, text]) => text.includes('gl_PointSize')).map(([name]) => name), []);
  assert.ok(sources.filter(([, text]) => text.includes('uPointScale: POINT_SCALE')).length >= 4);
});
