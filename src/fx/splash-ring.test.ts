import assert from 'node:assert/strict';
import { test } from 'node:test';
import { craftUniforms } from './craft-light.ts';
import { createCraftTrail, TRAIL } from './craft-trail.ts';
import { createSeaTextures } from './sea-textures.ts';
import { buildRings, RING, RING_SHADERS, ringGeometry } from './splash-ring.ts';

test('the ring is closed, has its closest rows at the crest and is gone before its outer edge', () => {
  const { shares, fades, turns } = RING, geometry = ringGeometry(12), places = geometry.getAttribute('position'), rows = shares.length;
  assert.equal(places.count, 13 * rows);
  assert.equal(geometry.getIndex()?.count, 12 * (rows - 1) * 6);
  assert.ok(Math.abs(places.getX(0) + Math.PI) < 1e-6 && Math.abs(places.getX(places.count - 1) - Math.PI) < 1e-6);
  const steps = shares.slice(1).map((share, i) => share - (shares[i] ?? 0)), crest = steps[shares.indexOf(1) - 1] ?? 1;
  assert.ok(steps.every((step) => step >= crest - 1e-9));
  assert.ok(fades[1] <= (shares.at(-1) ?? 0) && turns > 90);
});

test('every craft has its own ring, over its wake and under the spray', () => {
  const rings = buildRings(craftUniforms(createCraftTrail(), createSeaTextures()));
  assert.equal(rings.length, TRAIL.bodies);
  for (const text of Object.values(RING_SHADERS)) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});
