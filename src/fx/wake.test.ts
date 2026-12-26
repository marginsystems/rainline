import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FLOAT } from '../../sim/mirage/craft.ts';
import { craftUniforms } from './craft-light.ts';
import { createCraftTrail, TRAIL } from './craft-trail.ts';
import { createSeaTextures } from './sea-textures.ts';
import { RING, RING_SHADERS } from './splash-ring.ts';
import { SPRAY_SOURCES } from './spray-shape.ts';
import { buildWakes, WAKE, WAKE_SHADERS, wakeGeometry, wakeRows } from './wake.ts';

test('the wake is one ribbon with close rows behind the stern and a row for every sample further back', () => {
  const rows = wakeRows(), geometry = wakeGeometry(4, [0, 0.5, 1, 2]);
  assert.equal(geometry.getAttribute('position').count, 5 * 4);
  assert.equal(geometry.getIndex()?.count, 4 * 3 * 6);
  assert.equal(rows[0], 0);
  assert.equal(rows.at(-1), TRAIL.samples - 1);
  for (let i = 1; i < rows.length; i++) assert.ok((rows[i] ?? 0) > (rows[i - 1] ?? 0) && (rows[i] ?? 0) - (rows[i - 1] ?? 0) <= 1.01);
  assert.ok(((rows[20] ?? 9) - (rows[19] ?? 0)) * TRAIL.step < 0.35);
});

test('the wake of a fast boat is long enough to be seen for 150 metres', () => {
  const metres = (TRAIL.samples - 1) * TRAIL.step * WAKE.tail[0], seconds = 150 / FLOAT.speed;
  assert.ok(metres > 150);
  assert.ok(Math.exp(-seconds / WAKE.arms.foamLasts) * WAKE.arms.foam > 0.25);
});

test('the bow waves start at the sponsons and break into patches after about a length of the boat', () => {
  assert.ok(Math.abs(WAKE.arms.from - SPRAY_SOURCES.tip.from[0]) < 0.1);
  const [from, to] = WAKE.breaks.after.map((seconds) => seconds * FLOAT.speed);
  assert.ok((from ?? 0) < 4.5 && (to ?? 0) > 4.5 && (to ?? 0) < 9);
});

test('close to the stern the foam is closed, further back it opens', () => {
  assert.ok(WAKE.core.foam[0] > 1 && WAKE.core.foam[1] < 0.75);
  const wakes = buildWakes(craftUniforms(createCraftTrail(), createSeaTextures()));
  assert.equal(wakes.length, TRAIL.bodies);
  assert.ok(wakes.every(({ renderOrder }) => renderOrder < 0));
  for (const text of Object.values(WAKE_SHADERS)) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});

test('the near side of a bow wave hides its far side, and no two wakes lie at one height', () => {
  const wakes = buildWakes(craftUniforms(createCraftTrail(), createSeaTextures()));
  assert.ok(wakes.every(({ material }) => material instanceof THREE.ShaderMaterial && material.depthWrite && material.side === THREE.DoubleSide));
  assert.ok(RING.lift > WAKE.lift && RING.lift < WAKE.lift + WAKE.apart);
  for (const { vertex } of [WAKE_SHADERS, RING_SHADERS]) assert.ok(vertex.includes(`float(uBody) * ${WAKE.apart} `));
});

test('the crest of a bow wave is wider than a column of the ribbon where it begins', () => {
  const column = (WAKE.arms.from + WAKE.room[0]) * 2 / WAKE.columns, slimmest = WAKE.arms.wide[0] * 0.62;
  assert.ok(slimmest > column, String([slimmest, column]));
});
