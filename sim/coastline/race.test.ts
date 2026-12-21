import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCar } from '../car.ts';
import { buildTrack, DUSK_CIRCUIT } from '../track.ts';
import { createCircuitDrive, raceDrive } from './race.ts';
import { profile } from './garage.ts';
import { finishCarStep } from './drive.ts';

test('wet reference profile matches Coastline 16358a9 through entry, countersteer, grip recovery and boost', () => {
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
    const drive = raceDrive(car, input, dt, 1, false, profile.handling);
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

test('720 reference wet asphalt ticks match Coastline 16358a9 Rapier supercar replay without barriers', async () => {
  const track = { ...buildTrack(DUSK_CIRCUIT), halfWidth: 1000, wallOffset: 1100 };
  const car = createCar(track);
  Object.assign(car, { x: 0, z: 0, yaw: 0, vz: 32 });
  const physics = await createCircuitDrive(track, profile.handling);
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

const pad = { ...buildTrack(DUSK_CIRCUIT), halfWidth: 1000, wallOffset: 1100 };

async function slide(speed: number, wet: number, entry: 'tap' | 'hold' | 'brake' | 'counter' | 'power', direction = 1) {
  const car = createCar(pad);
  Object.assign(car, { x: 0, z: 0, yaw: 0, vz: speed });
  const physics = await createCircuitDrive(pad);
  const slip: number[] = [];
  let peakYaw = 0, entered = false;
  try {
    physics.reset(car);
    for (let i = 0; i < 480; i++) {
      const steer = i >= 300 ? 0 : entry === 'counter' && i > 86 ? -direction : direction;
      const handbrake = entry !== 'brake' && entry !== 'power' && i >= 30 && i < (entry === 'hold' ? 270 : 62);
      const brake = entry === 'brake' && i >= 30 && i < 55 ? 1 : 0;
      physics.step(car, { steer, handbrake, brake, throttle: i < 300 ? 1 : 0, boost: false }, pad, 1 / 120, wet);
      slip.push(-direction * car.slip * 180 / Math.PI);
      peakYaw = Math.max(peakYaw, Math.abs(car.yawRate) * 180 / Math.PI);
      entered ||= car.drifting;
    }
    return { slip, peakYaw, entered, peak: Math.max(...slip.map(Math.abs)), recovered: !car.drifting };
  } finally {
    physics.dispose();
  }
}

test('the default Strada builds a scoring slide progressively and unwinds on release', async () => {
  for (const direction of [-1, 1]) {
    const run = await slide(25, 1, 'tap', direction);
    assert.ok(run.entered && run.recovered);
    assert.ok(Number(run.slip[61]) > 3 && Number(run.slip[61]) < 10);
    assert.ok(Number(run.slip[89]) > 12 && Number(run.slip[89]) < 20);
    assert.ok(run.peak > 18 && run.peak < 28 && run.peakYaw < 95);
    assert.ok(Math.abs(Number(run.slip[479])) < 2);
  }
});

test('holding full lock and handbrake for two seconds keeps a forward slide on wet and dry roads', async () => {
  for (const wet of [0, 1]) {
    for (const speed of [15, 25, 35, 45]) {
      const run = await slide(speed, wet, 'hold');
      assert.ok(run.entered && run.peak > 12 && run.peak < 35 && run.peakYaw < 115, JSON.stringify({ wet, speed, peak: run.peak, yaw: run.peakYaw }));
    }
  }
});

test('countersteer catches the tail while brake and power entries stay controllable', async () => {
  const caught = await slide(25, 1, 'counter');
  assert.ok(caught.entered && caught.peak > 12 && caught.peak < 20);
  assert.ok(Math.abs(Number(caught.slip[130])) < 5);
  const flick = await slide(25, 1, 'brake');
  const power = await slide(15, 1, 'power');
  for (const run of [flick, power]) assert.ok(run.entered && run.peak > 12 && run.peak < 30 && run.recovered);
});
