import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { craftUniforms } from './craft-light.ts';
import { createCraftTrail, TRAIL } from './craft-trail.ts';
import { createSeaTextures } from './sea-textures.ts';
import { buildSprays, DROP_FRAGMENT, DROP_VERTEX, MIST_FRAGMENT, MIST_VERTEX, SPRAY, sprayGeometry } from './spray.ts';
import { SOURCE_COUNT } from './spray-shape.ts';

test('drops fly in strings that start together, mist each on its own', () => {
  const { cluster } = SPRAY.drops, drops = sprayGeometry(cluster * 4, cluster).getAttribute('aSeed'), mist = sprayGeometry(40, 1).getAttribute('aSeed');
  for (let i = 1; i < cluster; i++) {
    assert.equal(drops.getW(i), drops.getW(0));
    assert.ok(Math.abs(drops.getX(i) - drops.getX(0)) <= SPRAY.drops.phase);
  }
  assert.notEqual(drops.getW(cluster), drops.getW(0));
  assert.ok(new Set(Array.from({ length: 40 }, (_, i) => mist.getX(i))).size > 38);
});

test('the player gets the thick spray and the rivals share a lighter one', () => {
  const { running, bursts } = buildSprays(craftUniforms(createCraftTrail(), createSeaTextures()));
  assert.deepEqual([running.length, bursts.length], [TRAIL.bodies, TRAIL.bodies]);
  const drops = (body: number): number => (running[body]?.[1]?.geometry as THREE.InstancedBufferGeometry).instanceCount;
  assert.ok(drops(0) > drops(1) * 2);
  assert.equal(running[1]?.[1]?.geometry, running[2]?.[1]?.geometry);
  assert.equal(new Set([...running, ...bursts].flat().map(({ material }) => material)).size, 4);
});

test('every source of the sheets throws drops, the mist is long and thin and never thick, and the texts are whole', () => {
  assert.equal(SPRAY.sources.length, SOURCE_COUNT);
  assert.equal(SPRAY.sources.at(-1), 1);
  for (let source = 0; source < SOURCE_COUNT; source++) assert.match(DROP_VERTEX, new RegExp(`struck\\([^)]*\\b${source}\\b`));
  assert.ok(SPRAY.mist.long[0] > 2 && Math.max(SPRAY.mist.opacity, SPRAY.mist.burstOpacity) < 0.4);
  assert.ok(SPRAY.mist.wash.opacity < 0.5 && SPRAY.mist.wash.wide > 1.5 && SPRAY.mist.wash.long < 0.5);
  assert.match(MIST_VERTEX, /made\.hard = -1\.0/);
  for (const text of [DROP_VERTEX, DROP_FRAGMENT, MIST_VERTEX, MIST_FRAGMENT]) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});
