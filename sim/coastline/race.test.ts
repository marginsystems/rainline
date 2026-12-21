import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCar } from '../car.ts';
import { buildTrack, DUSK_CIRCUIT } from '../track.ts';
import { createCircuitDrive, raceDrive } from './race.ts';
import { profile } from './garage.ts';
import { finishCarStep } from './drive.ts';

test('wet Strada matches Coastline 16358a9 through entry, countersteer, grip recovery and boost', () => {
  const car = createCar(buildTrack(DUSK_CIRCUIT));
  Object.assign(car, { x: 0, z: 0, yaw: 0, vz: 32 });
  const samples = new Map([
    [127, [2.3754877391, -0.310635562, 34.776497024, true]],
    [199, [0.799878122, -0.626624404, 30.356238702, true]],
    [285, [-0.246148314, -0.086222581, 37.130971788, true]],
    [533, [0.000000567, -0.000004823, 52.893815527, false]],
    [719, [0, 0, 45.457688014, false]],
  ]);
  const dt = 1 / 120;
  for (let i = 0; i < 720; i++) {
    const input = replay(i);
    const drive = raceDrive(car, input, dt, 1, false);
    finishCarStep(car, input, false, drive, dt, true, profile.tune);
    const sample = samples.get(i);
    if (!sample) continue;
    for (const [k, value] of [car.yawRate, car.slip, car.forwardSpeed].entries()) {
      assert.ok(Math.abs(value - Number(sample[k])) < 1e-6);
    }
    assert.equal(car.drifting, sample[3]);
  }
});

function replay(i: number) {
  return {
    throttle: i < 620 ? 1 : 0, brake: i >= 620 ? 1 : 0,
    steer: i < 80 ? 0 : i < 200 ? 1 : i < 286 ? -0.68 : i < 440 ? 0.3 : 0,
    handbrake: i >= 95 && i < 128, boost: i >= 470 && i < 534,
  };
}

test('720 wet asphalt ticks match Coastline 16358a9 Rapier supercar replay without barriers', async () => {
  const track = { ...buildTrack(DUSK_CIRCUIT), halfWidth: 1000, wallOffset: 1100 };
  const car = createCar(track);
  Object.assign(car, { x: 0, z: 0, yaw: 0, vz: 32 });
  const physics = await createCircuitDrive(track);
  const digest = createHash('sha256');
  try {
    physics.reset(car);
    for (let i = 0; i < 720; i++) {
      physics.step(car, replay(i), track, 1 / 120, 1);
      const pose = [car.x, car.z, car.yaw, car.vx, car.vz, car.yawRate, car.slip, car.forwardSpeed, Number(car.drifting)];
      digest.update(JSON.stringify(pose.map(value => Math.round(value * 1e6))));
    }
    assert.equal(digest.digest('hex'), '4149330998c80bd468c482d3efb51ab0eb436f8426e3642d2b5992362426a892');
  } finally {
    physics.dispose();
  }
});
