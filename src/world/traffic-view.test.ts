import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, STATION } from '../../sim/mirage/course.ts';
import { buildTrack } from '../../sim/track.ts';
import { firmFoot, groundPitch, groundUnder, shouldUploadInstances, trafficGroundYaw } from './traffic-view.ts';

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

test('cars stand on the climbs with their nose along the slope, whichever way they face', () => {
  const track = buildTrack(MIRAGE_COAST), climb = 2300, lap = track.length;
  assert.ok(groundUnder(track, climb, 4) > 8);
  assert.equal(groundUnder(track, climb + lap, 4), groundUnder(track, climb, 4));
  assert.ok(groundPitch(track, climb, -4, 1) < -0.05);
  assert.ok(Math.abs(groundPitch(track, climb, 4, -1) + groundPitch(track, climb, 4, 1)) < 1e-9);
  assert.ok(Math.abs(groundPitch(track, STATION.rampTo - 0.5, 4, 1) - groundPitch(track, STATION.rampTo - 2, 4, 1)) < 0.05);
  const flat = { ...track };
  delete (flat as { relief?: unknown }).relief;
  assert.equal(groundUnder(flat, climb, 4), 0);
  assert.equal(groundPitch(flat, climb, 4, 1), 0);
});

test('the shade under a vehicle ends more firmly without growing', () => {
  const foot = { half: [0.9, 2.2], middle: 0.1, tyre: [0.8, 1.3, -1.3], gap: 0.3 } as const, firm = firmFoot(foot);
  assert.ok(firm.gap > 0 && firm.gap < foot.gap);
  assert.deepEqual({ ...firm, gap: foot.gap }, foot);
});
