import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { coatFragment } from './car-coat.ts';
import { LIVERIES } from './car-livery.ts';
import { CAR_PAINTS } from './car-model.ts';
import { createPaintShop } from './car-paint.ts';

test('one paint shader serves every finish, so changing paint compiles nothing', () => {
  const shop = createPaintShop(null), source = coatFragment(THREE.ShaderLib.physical.fragmentShader, shop.dressing);
  const layers = shop.dressing.uniforms.uWrapLayers, marks = shop.dressing.uniforms.uMarks;
  assert.match(source, /wrapAt\(vRest/);
  assert.match(source, /normalMatrix \* flakeTilt\(vRest/);
  assert.equal(source.match(/uniform mat3 normalMatrix;/g)?.length, 1);
  for (const paint of CAR_PAINTS) {
    shop.spray(paint);
    const livery = paint.livery ? LIVERIES[paint.livery] : null;
    assert.equal(layers?.value, livery?.layers.length ?? 0, paint.id);
    assert.equal(marks?.value, livery?.marks.length ?? 0, paint.id);
  }
});
