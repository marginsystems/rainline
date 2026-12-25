import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FLORA, LEAF_LIGHT, LEAF_SHEEN } from './flora.ts';

const SOURCE = readFileSync(new URL('./flora.ts', import.meta.url), 'utf8');

test('a leaf smaller than a pixel cannot flash, because what its corners send is held between 0 and 1', () => {
  assert.ok(SOURCE.includes('vec3 leafSent = clamp(vLeaf.xyz, 0.0, 1.0);'));
  assert.deepEqual(SOURCE.match(/vLeaf\.[xyz]+/g), ['vLeaf.xyz']);
  assert.ok(SOURCE.includes('* leafSent.z * leafSent.y;'));
});

test('dry tufts beside the road stay straw brown in full sun instead of burning out to cream', () => {
  for (const name of ['grass', 'rooibos', 'straw'] as const) assert.equal(FLORA.species[name].light, 'dry');
  const { sun, cap } = LEAF_LIGHT.dry;
  assert.ok(Math.max(...sun) < 0.85 && cap[0] < cap[1] && cap[1] < 0.35);
});

test('leaves against the light stay green by day: they mirror little of the sun and the sky, at night all of the lamps', () => {
  assert.ok(LEAF_SHEEN.sun > 0 && LEAF_SHEEN.sun < 0.5 && LEAF_SHEEN.sky > 0 && LEAF_SHEEN.sky < 0.5);
  for (const line of ['reflectedLight.directSpecular *= mix(${glslNumber(LEAF_SHEEN.sun)}, 1.0, uTurn);', 'radiance *= mix(${glslNumber(LEAF_SHEEN.sky)}, 1.0, uTurn);']) assert.ok(SOURCE.includes(line), line);
});
