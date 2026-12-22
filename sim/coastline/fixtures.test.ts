import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCar, repairCar } from '../car.ts';
import { buildTrack, MIDNIGHT_LOOP, sampleAt } from '../track.ts';
import { createCircuitDrive } from './race.ts';
import { BREAK, Fixtures } from './fixtures.ts';
import { VEHICLES } from './spec.ts';

const dt = 1 / 120;
const track = buildTrack(MIDNIGHT_LOOP);
const coast = { steer: 0, throttle: 0, brake: 0, boost: false, handbrake: false };
for (const kind of ['sign', 'lamp'] as const) {
  test(kind + ' checks closing speed, breaks once, slides, settles and resets', () => {
    const post = { kind, x: 0, z: VEHICLES.supercar.halfLength };
    const scene = new Fixtures([post]);
    const car = createCar(track);
    Object.assign(car, { x: 0, z: 0, yaw: 0, vx: 30, vz: BREAK[kind].breakSpeed - 0.01 });
    scene.step(car, dt);
    assert.equal(scene.fallen.size, 0);
    assert.equal(car.damage, 0);
    assert.equal(car.impact, 0);
    assert.ok(car.vz < 0);
    Object.assign(car, { z: 0, vx: 0, vz: 32 });
    scene.step(car, dt);
    const motion = scene.fallen.get(post);
    assert.ok(motion);
    for (let i = 0; i < 600; i++) scene.step(car, dt);
    assert.equal(car.vz, 32 * BREAK[kind].retainedSpeed);
    assert.equal(motion.angle, Math.PI / 2);
    assert.ok(motion.z > post.z + 1);
    assert.equal(motion.vz, 0);
    scene.reset();
    assert.equal(scene.fallen.size, 0);
  });
}

test('Rapier runs through handbrake entry and a frontal wall impact damages the nose', async () => {
  const drive = await createCircuitDrive(track);
  try {
    const car = createCar(track);
    const s = sampleAt(track, 0);
    Object.assign(car, { x: s.x, z: s.z, vx: s.tx * 28, vz: s.tz * 28, yaw: Math.atan2(s.tx, s.tz) });
    drive.reset(car);
    for (let i = 0; i < 40; i++) drive.step(car, { ...coast, throttle: 1, steer: 1, handbrake: i >= 12 }, track, dt, 1);
    assert.ok(car.drifting && drive.ride.grounded);
    assert.ok(Math.abs(car.yawRate) > 1);
    Object.assign(car, { x: s.x, z: s.z, vx: s.nx * 40, vz: s.nz * 40, yaw: Math.atan2(s.nx, s.nz), yawRate: 0 });
    drive.reset(car);
    for (let i = 0; i < 60; i++) drive.step(car, coast, track, dt, 1);
    assert.ok(car.structure && car.structure.crush.nose > 0.5);
    assert.ok(car.structure.debris.nose);
    assert.ok(Math.abs(car.lateral) < track.wallOffset);
    repairCar(car);
    drive.reset(car);
    assert.equal(car.structure.crush.nose, 0);
    assert.equal(car.structure.hitCount, 0);
  } finally {
    drive.dispose();
  }
});
