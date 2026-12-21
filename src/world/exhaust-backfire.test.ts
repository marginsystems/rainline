import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createExhaustBackfire } from './exhaust-backfire.ts';

test('each backfire flame starts at its outlet and points rearward with the moving chassis', () => {
  const car = new THREE.Group();
  const chassis = new THREE.Group();
  car.add(chassis);
  const outlets = [-0.48, 0.48].map((side) => {
    const outlet = new THREE.Object3D();
    outlet.position.set(side, 0.225, -2.24);
    chassis.add(outlet);
    return outlet;
  });
  const backfire = createExhaustBackfire(outlets);
  assert.equal(backfire.flames.length, 2);
  assert.ok(backfire.flames.every((flame) => !flame.visible));
  backfire.update(true, 1 / 60);
  car.position.set(62, 0.6, -21);
  car.rotation.y = 1.8;
  chassis.position.y = -0.04;
  chassis.rotation.set(0.12, 0, -0.07);

  for (const [index, flame] of backfire.flames.entries()) {
    const outlet = outlets[index];
    assert.ok(outlet);
    assert.ok(flame.visible);
    const mouth = outlet.getWorldPosition(new THREE.Vector3());
    assert.ok(flame.getWorldPosition(new THREE.Vector3()).distanceTo(mouth) < 1e-6);
    flame.geometry.computeBoundingBox();
    const bounds = flame.geometry.boundingBox;
    assert.ok(bounds && Math.abs(bounds.max.z) < 1e-6 && bounds.min.z < -0.3);
    const tip = flame.localToWorld(new THREE.Vector3(0, 0, bounds.min.z));
    const behind = new THREE.Vector3(0, 0, -1).transformDirection(outlet.matrixWorld);
    assert.ok(tip.sub(mouth).normalize().dot(behind) > 0.999999);
  }

  const spill = car.getObjectByName('BackfireSpill');
  assert.ok(spill instanceof THREE.PointLight && spill.intensity > 0);
  const litOutlet = spill.parent;
  assert.ok(outlets.some((outlet) => outlet === litOutlet));
  backfire.update(false, 0.2);
  assert.equal(spill.intensity, 0);
  assert.ok(backfire.flames.every((flame) => !flame.visible));

  backfire.update(true, 1 / 60);
  assert.notEqual(spill.parent, litOutlet);
  backfire.reset();
  assert.equal(spill.intensity, 0);
  assert.ok(backfire.flames.every((flame) => !flame.visible));
});

test('nitrous sustains both jets beyond the backfire envelope and cuts on release', () => {
  const exhaust = createExhaustBackfire([new THREE.Object3D(), new THREE.Object3D()]);
  for (let tick = 0; tick < 120; tick++) exhaust.update(false, 1 / 60, 1);
  assert.ok(exhaust.flames.every(flame => flame.visible && flame.scale.z > 1.4));
  exhaust.update(false, 1 / 60);
  assert.ok(exhaust.flames.every(flame => !flame.visible));
});
