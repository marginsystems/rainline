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

test('every source of the sheets throws drops, the mist hangs in round soft puffs that grow and are never thick, and the texts are whole', () => {
  assert.equal(SPRAY.sources.length, SOURCE_COUNT);
  assert.equal(SPRAY.sources.at(-1), 1);
  for (let source = 0; source < SOURCE_COUNT; source++) assert.match(DROP_VERTEX, new RegExp(`struck\\([^)]*\\b${source}\\b`));
  const { mist } = SPRAY;
  assert.equal(mist.sources.length, SOURCE_COUNT);
  assert.equal(mist.sources.at(-1), 1);
  for (const shares of [SPRAY.sources, mist.sources]) for (let i = 1; i < shares.length; i++) assert.ok((shares[i] ?? 0) > (shares[i - 1] ?? 1));
  assert.ok(mist.high[0] < 1 && mist.high[1] < 2 && mist.tail > 1);
  for (const part of [mist.beside, mist.astern]) assert.ok(part.high <= 1 && part.opacity < 0.8 && part.wide >= 1);
  assert.ok(mist.long[1] < 1.5 && mist.grows[0] > mist.wide[1] && Math.max(mist.opacity, mist.burstOpacity) < 0.4);
  assert.ok(Math.max(...mist.lit.shade) < 0.85 && Math.max(...mist.lit.sun) < 1.3 && mist.lit.shade[2] > mist.lit.shade[0] && mist.lit.sun[0] > mist.lit.sun[2]);
  assert.ok(SPRAY.mist.wash.opacity < 0.5 && SPRAY.mist.wash.wide > 1.5 && SPRAY.mist.wash.long < 0.5);
  assert.match(MIST_VERTEX, /made\.hard = -1\.0/);
  for (const text of [DROP_VERTEX, DROP_FRAGMENT, MIST_VERTEX, MIST_FRAGMENT]) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});

test('the spray stays cheap: most of it is drops, the large puffs of mist are few', () => {
  const { drops, mist } = SPRAY;
  for (const [flying, hanging] of [[drops.count, mist.count], [drops.burst, mist.burst]] as const) {
    assert.ok(flying[0] <= 12250 && hanging[0] <= 262);
    assert.ok(flying[1] <= flying[0] / 3 && hanging[1] <= hanging[0] / 3);
    assert.ok(hanging[0] < flying[0] / 40);
  }
});
