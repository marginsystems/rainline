import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt } from '../../../sim/world/world.ts';
import { BEACH_SIGNS, planBeachSigns, signMatrix, signShadowGeometry } from './beach-signs.ts';

const world = buildWorld(MALIBU);
const signs = planBeachSigns(world);

test('rule signs stand just inside open beaches, off the road', () => {
  assert.ok(signs.length >= 6);
  for (const sign of signs) {
    const fromVerge = sign.z - sandStartAt(world, sign.x);
    assert.ok(fromVerge > 0 && fromVerge < BEACH_SIGNS.fromVerge[1] + 1);
    assert.equal(onAnyRoad(world.index, sign.x, sign.z, BEACH_SIGNS.roadMargin), null);
  }
  for (let variant = 0; variant < BEACH_SIGNS.variants; variant++) assert.ok(signs.some((sign) => sign.variant === variant));
});

test('sign faces turn toward the road and stand nearly upright', () => {
  for (const sign of signs) {
    const matrix = signMatrix(sign);
    const face = new THREE.Vector3(0, 0, 1).transformDirection(matrix);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(matrix);
    assert.ok(face.z < -Math.cos(BEACH_SIGNS.yawJitter + BEACH_SIGNS.lean * 2));
    assert.ok(up.y > Math.cos(BEACH_SIGNS.lean * Math.SQRT2) - 1e-9);
  }
});

test('each post reads its own half of the shadow atlas', () => {
  for (let variant = 0; variant < BEACH_SIGNS.variants; variant++) {
    const uv = signShadowGeometry(variant).getAttribute('uv');
    for (let i = 0; i < uv.count; i++) assert.ok(uv.getX(i) >= variant / BEACH_SIGNS.variants - 1e-6 && uv.getX(i) <= (variant + 1) / BEACH_SIGNS.variants + 1e-6);
  }
  assert.ok(existsSync(`public/${BEACH_SIGNS.url}`));
  assert.ok(existsSync(`public/${BEACH_SIGNS.shadowUrl}`));
});
