import assert from 'node:assert/strict';
import { test } from 'node:test';
import { craftUniforms } from './craft-light.ts';
import { createCraftTrail, TRAIL } from './craft-trail.ts';
import { createSeaTextures } from './sea-textures.ts';
import { buildJets, JET, JET_SHADERS, jetGeometry } from './jet-flame.ts';

test('the box of the flame starts at the nozzle, points backwards and holds the longest flame', () => {
  const geometry = jetGeometry();
  geometry.computeBoundingBox();
  assert.deepEqual(geometry.boundingBox?.min.toArray(), [-1, -1, -1]);
  assert.deepEqual(geometry.boundingBox?.max.toArray(), [1, 1, 0]);
  assert.ok(JET.box[1] > JET.long[1] && JET.long[1] < 4);
});

test('the flame is hot white and orange with a thin blue skin, not a coloured light', () => {
  const [red, green, blue] = JET.core.colour;
  assert.ok(red >= green && green > blue && blue > 0.5);
  assert.ok(JET.sheath.gain < JET.core.gain / 4);
  assert.ok(JET.tongue.colour[0] > JET.tongue.colour[1] && JET.tongue.colour[1] > JET.tongue.colour[2]);
});

test('every craft has its own flame', () => {
  assert.equal(buildJets(craftUniforms(createCraftTrail(), createSeaTextures())).length, TRAIL.bodies);
  for (const text of Object.values(JET_SHADERS)) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});
