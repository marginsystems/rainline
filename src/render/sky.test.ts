import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { WIDE_SHARE } from './close-shadow.ts';
import { createShadowLight } from './sky.ts';

const WIDE = { mapSize: 4096, halfExtent: 150, distance: 520 } as const;
const make = () => createShadowLight(new THREE.Scene(), { direction: [0.55, 0.4, 0.73], colour: 0xffffff, intensity: 1, halfExtent: 74, wide: WIDE, distance: 240 });

test('a big shadow map covers more road at the same sharpness', () => {
  const sun = make();
  sun.setMapSize(2048);
  const near = sun.halfExtent, sharp = (near * 2) / 2048;
  sun.setMapSize(4096);
  assert.equal(near, 74);
  assert.equal(sun.halfExtent, 150);
  assert.ok(Math.abs((sun.halfExtent * 2) / 4096 / sharp - 1) < 0.02);
  assert.equal(sun.light.shadow.camera.right, 150);
  assert.equal(sun.light.shadow.camera.far, 1040);
});

test('the wide view leaves a strip of the map to the cars and keeps square texels', () => {
  const sun = make();
  for (const size of [1024, 2048, 4096]) {
    sun.setMapSize(size);
    const { camera, mapSize } = sun.light.shadow, share = sun.light.shadow.getViewport(0);
    assert.deepEqual(share.toArray(), [0, 0, 1, WIDE_SHARE]);
    assert.ok(Math.abs((camera.top - camera.bottom) / (mapSize.y * share.w) - (camera.right - camera.left) / mapSize.x) < 1e-9);
  }
});

test('the shadow box moves in whole texels, so edges do not crawl', () => {
  const sun = make(), right = new THREE.Vector3(), texel = 300 / 4096;
  sun.setMapSize(4096);
  sun.follow(10, 20);
  right.crossVectors(new THREE.Vector3(0, 1, 0), sun.direction).normalize();
  const from = sun.light.target.position.dot(right);
  sun.follow(11.37, 20.91);
  const steps = (sun.light.target.position.dot(right) - from) / texel;
  assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6 && steps !== 0);
});

test('no shadow map means no shadows', () => {
  const sun = make();
  sun.setMapSize(0);
  assert.equal(sun.light.castShadow, false);
});
