import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { tierAt } from './quality.ts';
import { waterScale } from './quality/water-scale.ts';
import { reflectionScale } from './quality/reflection-scale.ts';
import { POINT_SCALE } from './point-size.ts';
import { COLOR_ONLY_RESOLVE, PlanarReflection, REFLECTED_LAYER, REFLECTION_MSAA_SAMPLES, WATER_LAYER } from './reflection.ts';

test('the multisampled reflection resolves only its colour, because nothing reads its depth', () => {
  const reflection = new PlanarReflection();
  assert.equal(reflection.target.samples, REFLECTION_MSAA_SAMPLES);
  assert.equal(reflection.target.resolveDepthBuffer, false);
  assert.equal(reflection.target.resolveStencilBuffer, false);
  assert.equal(reflection.target.storeMultisampledDepthBuffer, false);
  assert.equal(reflection.target.storeMultisampledStencilBuffer, false);
  assert.equal(COLOR_ONLY_RESOLVE.storeMultisampledDepthBuffer, false);
  assert.equal(COLOR_ONLY_RESOLVE.storeMultisampledStencilBuffer, false);
  assert.equal(reflection.target.depthBuffer, true);
});

test('reflected points shrink only during a reduced resolution pass', () => {
  const sea = new PlanarReflection(REFLECTION_MSAA_SAMPLES, [REFLECTED_LAYER, WATER_LAYER], true), road = new PlanarReflection();
  sea.setSize(1728, 1032, 0.5);
  road.setSize(1728, 1032);
  assert.deepEqual([sea.target.width, sea.target.height, road.target.width, road.target.height], [864, 516, 1728, 1032]);
  const camera = new THREE.PerspectiveCamera(), scales: number[] = [], renderer = { getRenderTarget: () => null, setRenderTarget: () => undefined, clear: () => undefined, render: () => { scales.push(POINT_SCALE.value); } };
  camera.position.y = 2;
  camera.updateMatrixWorld();
  for (const mirror of [sea, road]) Reflect.apply(mirror.update, mirror, [renderer, new THREE.Scene(), camera]);
  assert.deepEqual([...scales, POINT_SCALE.value], [0.5, 1, 1]);
});

test('no wet road mirrors anything while its mirror picture is drawn, so no light in the picture feeds on itself, and afterwards the mirror is back', () => {
  const road = new PlanarReflection(), camera = new THREE.PerspectiveCamera(), strengths: number[] = [];
  camera.position.y = 2;
  camera.updateMatrixWorld();
  const draw = (render: () => void): void => {
    Reflect.apply(road.update, road, [{ getRenderTarget: () => null, setRenderTarget: () => undefined, clear: () => undefined, render }, new THREE.Scene(), camera]);
  };
  for (const strength of [1, 0.4]) {
    road.strength.value = strength;
    draw(() => { strengths.push(road.strength.value); });
    assert.equal(road.strength.value, strength);
  }
  assert.deepEqual(strengths, [0, 0]);
  assert.throws(() => { draw(() => { throw new Error('lost'); }); });
  assert.equal(road.strength.value, 0.4, 'also after a failed picture');
});

test('Ultra draws the road mirror at the actual buffer size, the sea at half of it, and resets the mip bias after a tier change', () => {
  for (const [scale, width, height, bias] of [[reflectionScale, 3456, 1724, 0], [waterScale, 1728, 862, -1]] as const) {
    const mirror = new PlanarReflection();
    const reduced = scale(tierAt(1));
    mirror.setSize(2880, 1720, reduced);
    assert.deepEqual([mirror.target.width, mirror.target.height], [Math.floor(2880 * reduced), Math.floor(1720 * reduced)]);
    assert.equal(mirror.level.value, Math.log2(reduced));
    mirror.setSize(3456, 1724, scale(tierAt(0)));
    assert.deepEqual([mirror.target.width, mirror.target.height, mirror.level.value], [width, height, bias]);
    assert.equal(mirror.target.samples, 4);
  }
});

test('a smeared mirror asks the card for long looks and builds its picture anew only once', () => {
  const road = new PlanarReflection();
  let rebuilt = 0;
  road.target.addEventListener('dispose', () => { rebuilt++; });
  for (const probes of [8, 8]) road.smear(probes);
  assert.deepEqual([road.target.texture.anisotropy, rebuilt], [8, 1]);
});
