import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createHatchMotion, HATCH_MOTION } from './car-hatch.ts';

test('the lid pivots above the cargo floor and retracts both struts when shut', () => {
  const chassis = new THREE.Group(), pivot = new THREE.Group();
  pivot.name = HATCH_MOTION.name;
  pivot.position.set(0, 1.184, -0.835);
  chassis.add(pivot);
  const hatch = createHatchMotion(chassis);
  assert.ok(hatch);
  const rods = chassis.getObjectByName('HatchSupports');
  assert.ok(rods && !rods.visible);
  const latch = new THREE.Vector3(0, -0.31, -1.29);
  const closed = pivot.localToWorld(latch.clone());
  hatch.setOpen(true);
  for (let frame = 0; frame < 120; frame++) hatch.update(1 / 60);
  assert.equal(pivot.rotation.x, HATCH_MOTION.openRadians);
  assert.ok(rods.visible);
  assert.ok(pivot.localToWorld(latch.clone()).y > closed.y + 1);
  for (const rod of rods.children) assert.ok(Number.isFinite(rod.scale.y) && rod.scale.y > 0);
  hatch.setOpen(false);
  for (let frame = 0; frame < 120; frame++) hatch.update(1 / 60);
  assert.equal(pivot.rotation.x, 0);
  assert.equal(rods.visible, false);
  assert.ok(pivot.localToWorld(latch.clone()).distanceTo(closed) < 1e-6);
});

test('older car assets without a hatch pivot can still be loaded', () => {
  const chassis = new THREE.Group();
  assert.equal(createHatchMotion(chassis), null);
  assert.equal(chassis.children.length, 0);
});
