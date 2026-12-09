import assert from 'node:assert/strict';
import test from 'node:test';
import { blendRagdollAngles, createPedestrianRagdoll, PEDESTRIAN_RIG, ragdollOrigin, ragdollPose, stepPedestrianRagdoll } from './pedestrian-ragdoll.ts';

test('a moving body lands on the ground with independently posed arm and leg joints', () => {
  const ragdoll = createPedestrianRagdoll(3, 0.17, 9, 3.6, -2.7);
  const start = ragdollPose(ragdoll);
  const floor = (x: number): number => x < 4 ? 0.17 : 0;
  let differentLegs = 0, differentArms = 0;
  for (let step = 0; step < 160; step++) {
    stepPedestrianRagdoll(ragdoll, 1 / 120, floor);
    const { arms, legs } = ragdollPose(ragdoll);
    differentLegs = Math.max(differentLegs, Math.abs(legs[0] - legs[2]));
    differentArms = Math.max(differentArms, Math.abs(arms[0] - arms[2]));
  }
  const pose = ragdollPose(ragdoll), { joints } = ragdoll;
  assert.ok(ragdollOrigin(ragdoll).x > 3.3);
  assert.ok(pose.y < start.y - 0.35);
  assert.ok(Math.abs(pose.pitch) > 0.8);
  assert.ok(pose.arms.every(Number.isFinite) && pose.legs.every(Number.isFinite));
  assert.ok(differentLegs > 0.1 && differentArms > 0.05);
  for (const joint of Object.values(joints)) assert.ok(joint.y >= floor(ragdoll.x + Math.sin(ragdoll.yaw) * joint.z) + joint.radius - 1e-6);
  const thigh = Math.hypot(joints.leftKnee.y - joints.pelvis.y, joints.leftKnee.z - joints.pelvis.z);
  assert.ok(Math.abs(thigh - PEDESTRIAN_RIG.femur) < 0.025);
});

test('joint interpolation takes the short path across the angle seam', () => {
  const [angle] = blendRagdollAngles([3.1, 0, 0, 0], [-3.1, 0, 0, 0], 0.5);
  assert.ok(Math.abs(angle - Math.PI) < 0.01);
});
