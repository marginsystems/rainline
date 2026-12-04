import assert from 'node:assert/strict';
import { test } from 'node:test';
import { footPose, GAIT, walkingFoot } from './town-gait.ts';

test('stance keeps the foot at the pavement and swing lifts it', () => {
  const pose = footPose();
  for (let phase = 0.1; phase < GAIT.stanceShare; phase += 0.04) {
    walkingFoot(phase * GAIT.stride, -1, 1, 0, pose);
    assert.ok(Math.abs(GAIT.hipHeight + pose.y - GAIT.ankleMetres) < 0.02);
    assert.ok(Math.abs(Math.hypot(pose.kneeY, pose.kneeZ) - GAIT.femur) < 1e-6);
    assert.ok(Math.abs(Math.hypot(pose.y - pose.kneeY, pose.z - pose.kneeZ) - GAIT.shin) < 1e-6);
  }
  walkingFoot(0.81 * GAIT.stride, -1, 1, 0, pose);
  assert.ok(GAIT.hipHeight + pose.y - GAIT.ankleMetres > 0.08);
});

test('a stopped walker plants both feet with no step lift', () => {
  const left = walkingFoot(17, -1, 0, 0, footPose());
  const right = walkingFoot(17, 1, 0, 0, footPose());
  assert.deepEqual(left, right);
  assert.ok(Math.abs(GAIT.hipHeight + left.y - GAIT.ankleMetres) < 1e-6);
});
