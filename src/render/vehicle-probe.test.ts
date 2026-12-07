import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { VehicleProbe } from './vehicle-probe.ts';

test('cube compilation and capture preserve the main material shadow program', async () => {
  const renderer: THREE.WebGLRenderer = Object.create(THREE.WebGLRenderer.prototype);
  const shadowMap = { enabled: true, needsUpdate: true };
  const observed: [boolean, boolean][] = [];
  Object.assign(renderer, {
    shadowMap,
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: () => {}, clear: () => {},
    compileAsync: async () => { observed.push([shadowMap.enabled, shadowMap.needsUpdate]); },
    render: () => { observed.push([shadowMap.enabled, shadowMap.needsUpdate]); },
  });
  const mirror = { value: 1 };
  const probe = new VehicleProbe(renderer, new THREE.Scene(), new THREE.Group(), new THREE.Mesh());
  await probe.compile();
  probe.setInterval(1);
  probe.update(0, 0, 0, mirror);
  assert.deepEqual(observed, [[true, true], [true, false]]);
  assert.equal(mirror.value, 1);
  assert.deepEqual(shadowMap, { enabled: true, needsUpdate: true });
});
