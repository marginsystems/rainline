import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FLOAT } from '../../sim/mirage/craft.ts';
import { CRAFT_PLACES } from '../world/craft-pose.ts';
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

test('the froth behind the boat stands in billows: they begin behind the sponsons, only ever rise above the sea, are shaded blue-green in their folds and sink within some seconds', () => {
  const { billow, lace } = WAKE;
  assert.ok(billow.rises[0] * FLOAT.speed >= -CRAFT_PLACES.sponsonStern[2] && billow.rises[0] < billow.rises[1]);
  assert.ok(billow.floor > 0 && billow.high * (1 - billow.floor) > 0.2 && billow.high * (1 - billow.floor) < 0.5);
  assert.match(WAKE_SHADERS.vertex, /max\(textureLod\(tSpray,/);
  assert.ok(billow.tint[0] < billow.tint[1] && billow.tint[1] < billow.tint[2] && billow.pale > billow.tint[2]);
  assert.ok(Math.exp(-4 / billow.lasts) < 0.05);
  assert.ok(lace.soft.every((soft) => soft > 0.25 && soft < 0.6));
});

test('the low sun gives the froth a lit side and a shadow behind every billow, with three reads of the spray sheet', () => {
  const { casts, pale, tint, reach } = WAKE.billow, { fragment } = WAKE_SHADERS;
  assert.ok(casts.least < 0.3 && casts.metres > reach * 4 && casts.over[0] < 0 && casts.over[1] > 0);
  assert.ok(pale < 0.9 && Math.max(...tint) < pale);
  assert.ok(fragment.includes('frothShaded(normal, cavity, lies)'));
  assert.equal(fragment.split(/texture(?:2D|Lod)\(tSpray/).length - 1, 3);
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
