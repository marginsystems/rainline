import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CAR_LEAN, leanAboutTheDoors } from './car-lean.ts';

test('a leaning body keeps its doors over its outline, whatever it does to the roof', () => {
  for (const [roll, pitch] of [[0.097, 0], [-0.097, 0.03], [0, -0.06], [0.05, 0.05]] as const) {
    const chassis = new THREE.Object3D(), door = new THREE.Vector3(0, CAR_LEAN.about, 0), roof = new THREE.Vector3(0, 1.1, 0);
    chassis.rotation.set(pitch, 0, roll);
    leanAboutTheDoors(chassis);
    chassis.updateMatrix();
    door.applyMatrix4(chassis.matrix);
    roof.applyMatrix4(chassis.matrix);
    assert.ok(Math.hypot(door.x, door.z) < 0.0005, `${door.x} ${door.z}`);
    if (roll !== 0) assert.ok(roof.x * roll < 0, `${roof.x}`);
  }
});

test('a level body stands where it stood', () => {
  const chassis = new THREE.Object3D();
  leanAboutTheDoors(chassis);
  assert.ok(Math.abs(chassis.position.x) + Math.abs(chassis.position.z) === 0);
});
