import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { VehicleProbe } from './vehicle-probe.ts';

const SIDES = 6;

function probed() {
  const renderer: THREE.WebGLRenderer = Object.create(THREE.WebGLRenderer.prototype);
  const shadowMap = { enabled: true, needsUpdate: true }, observed: [boolean, boolean][] = [];
  Object.assign(renderer, {
    shadowMap,
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: () => {}, clear: () => {},
    render: () => { observed.push([shadowMap.enabled, shadowMap.needsUpdate]); },
  });
  return { probe: new VehicleProbe(renderer, new THREE.Scene(), new THREE.Group(), new THREE.Mesh()), shadowMap, observed, mirror: { value: 1 } };
}

test('a capture keeps the shadow maps on, so it draws with the programs of the main view', () => {
  const { probe, shadowMap, observed, mirror } = probed();
  probe.setInterval(1);
  probe.update(0, 0, 0, mirror);
  assert.ok(observed.every(([enabled, update]) => enabled && !update));
  assert.equal(mirror.value, 1);
  assert.deepEqual(shadowMap, { enabled: true, needsUpdate: true });
});

test('the car has its reflection from the first frame, then one side is redrawn per frame', () => {
  const { probe, observed, mirror } = probed();
  probe.setInterval(1);
  const first = probe.update(0, 0, 0, mirror);
  assert.ok(first);
  assert.equal(observed.length, SIDES);
  assert.equal(probe.update(0, 0, 0.5, mirror), first);
  assert.equal(observed.length, SIDES);
  assert.equal(probe.update(0, 0, 1.2, mirror), first);
  assert.equal(observed.length, SIDES + 1);
});

test('a new interval never leaves the car without its reflection', () => {
  const { probe, observed, mirror } = probed();
  probe.setInterval(1);
  const first = probe.update(0, 0, 0, mirror);
  probe.setInterval(2);
  assert.equal(probe.update(0, 0, 0.1, mirror), first);
  assert.equal(observed.length, SIDES * 2);
  probe.setInterval(0);
  assert.equal(probe.update(0, 0, 0.2, mirror), null);
});
