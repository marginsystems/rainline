import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shouldUploadInstances, trafficGroundYaw } from './traffic-view.ts';

test('trafficGroundYaw combines track yaw, oncoming reversal, and steer angle on the ground plane', () => {
  assert.equal(trafficGroundYaw(0.4, 1, 0), 0.4);
  assert.ok(Math.abs(trafficGroundYaw(0.4, 1, 0.15) - 0.55) < 1e-9);
  assert.ok(Math.abs(trafficGroundYaw(0.4, -1, -0.1) - (0.4 + Math.PI - 0.1)) < 1e-9);
});

test('shouldUploadInstances skips empty-to-empty frames while syncing non-empty and clear transitions', () => {
  assert.equal(shouldUploadInstances(0, 0), false);
  assert.equal(shouldUploadInstances(3, 0), true);
  assert.equal(shouldUploadInstances(3, 3), true);
  assert.equal(shouldUploadInstances(0, 3), true);
});
