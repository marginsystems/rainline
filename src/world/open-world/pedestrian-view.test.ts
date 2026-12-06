import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InstancedBufferAttribute, PerspectiveCamera } from 'three';
import { lodNearWeight } from '../../render/lod-fade.ts';
import { buildPedestrianView, pedestrianDetailEnd, pedestrianSides } from './pedestrian-view.ts';

test('pedestrians use one instance per body, lower mesh detail at range, and cull behind the camera', () => {
  const view = buildPedestrianView(3);
  const camera = new PerspectiveCamera(65, 1.6, 0.3, 350);
  camera.position.set(0, 1.5, 0);
  camera.lookAt(0, 1.5, 1);
  camera.updateMatrixWorld(true);
  const pose = { x: 0, y: 0, z: 6, yaw: Math.PI, walking: true, waiting: false, stride: 0.7 };
  try {
    view.begin(camera, 0, 0);
    view.add(pose, 1, 0, 1, 0, 'street', 36, 112);
    view.add({ ...pose, z: 40 }, 2, 0, 1, 0, 'beach', 1600, 112);
    view.add({ ...pose, z: -8 }, 3, 0, 0, 0, 'seated', 64, 112);
    view.finish();
    assert.deepEqual(view.objects.map((mesh) => mesh.count), [1, 1, 2]);
    assert.equal(view.objects[0]?.instanceMatrix.updateRanges[0]?.count, 16);
    const legs = view.objects[1]?.geometry.getAttribute('aLegs');
    assert.ok(legs instanceof InstancedBufferAttribute);
    assert.equal(legs.updateRanges[0]?.count, 4);
    view.begin(camera, 0, 0);
    view.finish();
    assert.ok(view.objects.every((mesh) => mesh.count === 0 && !mesh.visible));
  } finally {
    view.dispose();
  }
});

test('walkers crossfade between the detailed and simple bodies and both are drawn wherever the fade shows them', () => {
  for (const detail of [112, 42]) {
    const end = pedestrianDetailEnd(detail);
    const width = end - (detail >= 70 ? 34 : 22);
    const range = { start: end - width * 2, end };
    assert.equal(lodNearWeight(end - width, range), 0.5);
    for (let distance = 0; distance < 120; distance += 0.25) {
      const weight = lodNearWeight(distance, range);
      const sides = pedestrianSides(distance, end);
      if (weight > 0) assert.ok(sides.near, `near missing at ${distance} m`);
      if (weight < 1) assert.ok(sides.far, `far missing at ${distance} m`);
    }
  }
  assert.deepEqual(pedestrianSides(5, pedestrianDetailEnd(112)), { near: true, far: false });
  assert.deepEqual(pedestrianSides(80, pedestrianDetailEnd(112)), { near: false, far: true });
});

test('a walker inside the fade band is drawn by both bodies', () => {
  const view = buildPedestrianView(2);
  const camera = new PerspectiveCamera(65, 1.6, 0.3, 350);
  camera.position.set(0, 1.5, 0);
  camera.lookAt(0, 1.5, 1);
  camera.updateMatrixWorld(true);
  try {
    view.begin(camera, 0, 0);
    view.add({ x: 0, y: 0, z: 34, yaw: Math.PI, walking: true, waiting: false, stride: 0.7 }, 1, 0, 1, 0, 'street', 34 * 34, 112);
    view.finish();
    assert.deepEqual(view.objects.map((mesh) => mesh.count), [1, 1, 1]);
  } finally {
    view.dispose();
  }
});
