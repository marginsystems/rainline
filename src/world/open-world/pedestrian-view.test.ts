import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InstancedBufferAttribute, PerspectiveCamera } from 'three';
import { buildPedestrianView } from './pedestrian-view.ts';

test('pedestrians use one instance per body, lower mesh detail at range, and cull behind the camera', () => {
  const view = buildPedestrianView(3);
  const camera = new PerspectiveCamera(65, 1.6, 0.3, 350);
  camera.position.set(0, 1.5, 0);
  camera.lookAt(0, 1.5, 1);
  camera.updateMatrixWorld(true);
  const pose = { x: 0, y: 0, z: 6, yaw: Math.PI, walking: true, waiting: false, stride: 0.7 };
  try {
    view.begin(camera);
    view.add(pose, 1, 0, 1, 0, 'street', 36, 112);
    view.add({ ...pose, z: 28 }, 2, 0, 1, 0, 'beach', 784, 42);
    view.add({ ...pose, z: -8 }, 3, 0, 0, 0, 'seated', 64, 112);
    view.finish();
    assert.deepEqual(view.objects.map((mesh) => mesh.count), [1, 1, 2]);
    assert.equal(view.objects[0]?.instanceMatrix.updateRanges[0]?.count, 16);
    const legs = view.objects[1]?.geometry.getAttribute('aLegs');
    assert.ok(legs instanceof InstancedBufferAttribute);
    assert.equal(legs.updateRanges[0]?.count, 4);
    view.begin(camera);
    view.finish();
    assert.ok(view.objects.every((mesh) => mesh.count === 0 && !mesh.visible));
  } finally {
    view.dispose();
  }
});
