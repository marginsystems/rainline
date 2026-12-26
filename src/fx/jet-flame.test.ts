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
  const [red, green, blue] = JET.heart.colour;
  assert.ok(red >= green && green > blue && blue > 0.45);
  for (const part of [JET.gas, JET.tail]) assert.ok(part.colour[0] > part.colour[1] && part.colour[1] > part.colour[2]);
  assert.ok(JET.skin.gain < JET.heart.gain / 2 && JET.skin.fall < JET.gas.fall / 2);
});

test('blue and orange gas never add up to pink or purple', () => {
  const [red, green, blue] = [0, 1, 2].map((channel) => (JET.gas.colour[channel] ?? 0) * JET.gas.gain + (JET.skin.colour[channel] ?? 0) * JET.skin.gain);
  assert.ok(red !== undefined && green !== undefined && blue !== undefined);
  assert.ok(red > green && green > blue * 1.2);
});

test('the flame fades out before the walls of its box, so that no straight edge shows', () => {
  assert.ok(JET.room[0] < JET.room[1] && JET.room[1] < JET.box[0]);
  assert.ok(JET.end[0] < JET.end[1] && JET.end[1] < JET.box[1]);
  assert.ok(JET.tail.radius + JET.tail.spreads * JET.end[1] < JET.box[0]);
});

test('every craft has its own flame', () => {
  assert.equal(buildJets(craftUniforms(createCraftTrail(), createSeaTextures())).length, TRAIL.bodies);
  for (const text of Object.values(JET_SHADERS)) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});
