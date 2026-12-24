import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAND_MIRROR, LAND_MIRROR_GLSL } from './land-mirror.ts';

test('paint mirrors dark land under a bright sky, softer on rough paint', () => {
  const { land, sky, skyline, soft } = LAND_MIRROR;
  assert.ok(land.sharp < land.rough && land.rough < 1 && sky >= 1);
  assert.ok(skyline.low < skyline.high && soft.least > 0);
});

test('the shader text holds decimals only', () => {
  assert.doesNotMatch(LAND_MIRROR_GLSL, /NaN|undefined|Infinity/);
  assert.doesNotMatch(LAND_MIRROR_GLSL.replace(/vec[234]|\.[xyzrgb]+/g, ''), /(?<![\w.])\d+(?![\w.])/);
});
