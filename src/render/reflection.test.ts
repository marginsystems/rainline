import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { POINT_SCALE } from './point-size.ts';
import { COLOR_ONLY_RESOLVE, PlanarReflection, REFLECTED_LAYER, REFLECTION_MSAA_SAMPLES, roadDrawn, WATER_DRAWN, WATER_LAYER } from './reflection.ts';

test('the multisampled reflection resolves only its colour, because nothing reads its depth', () => {
  const reflection = new PlanarReflection();
  assert.equal(reflection.target.samples, REFLECTION_MSAA_SAMPLES);
  assert.equal(reflection.target.resolveDepthBuffer, false);
  assert.equal(reflection.target.resolveStencilBuffer, false);
  assert.equal(reflection.target.depthBuffer, true);
});

test('the sea mirror draws half of each side, and its points shrink with it only while it is drawn', () => {
  const sea = new PlanarReflection(REFLECTION_MSAA_SAMPLES, [REFLECTED_LAYER, WATER_LAYER], true, WATER_DRAWN), road = new PlanarReflection();
  for (const mirror of [sea, road]) mirror.setSize(1728, 1032);
  assert.deepEqual([sea.target.width, sea.target.height, road.target.width, road.target.height], [864, 516, 1728, 1032]);
  const camera = new THREE.PerspectiveCamera(), scales: number[] = [], renderer = { getRenderTarget: () => null, setRenderTarget: () => undefined, clear: () => undefined, render: () => { scales.push(POINT_SCALE.value); } };
  camera.position.y = 2;
  camera.updateMatrixWorld();
  for (const mirror of [sea, road]) Reflect.apply(mirror.update, mirror, [renderer, new THREE.Scene(), camera]);
  assert.deepEqual([...scales, POINT_SCALE.value], [WATER_DRAWN, 1, 1]);
});

test('the road mirror draws no more than half of each side of the screen, and says which blur level its picture starts at', () => {
  const road = new PlanarReflection(), sizeAt = (scale: number): number[] => {
    road.setSize(2880 * scale, 1720 * scale, roadDrawn(scale));
    return [road.target.width, road.target.height, road.level.value];
  };
  assert.deepEqual(sizeAt(1), [1440, 860, -1]);
  assert.deepEqual(sizeAt(0.5), [1440, 860, 0]);
  assert.deepEqual(sizeAt(0.25), [720, 430, 0]);
});

test('a smeared mirror asks the card for long looks and builds its picture anew only once', () => {
  const road = new PlanarReflection();
  let rebuilt = 0;
  road.target.addEventListener('dispose', () => { rebuilt++; });
  for (const probes of [8, 8]) road.smear(probes);
  assert.deepEqual([road.target.texture.anisotropy, rebuilt], [8, 1]);
});
