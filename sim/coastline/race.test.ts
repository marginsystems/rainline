import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCar } from '../car.ts';
import { buildTrack, MIDNIGHT_LOOP, sampleAt } from '../track.ts';
import { createCircuitDrive, raceDrive } from './race.ts';
import { profile } from './garage.ts';
import { finishCarStep } from './drive.ts';

test('with Coastline’s numbers the wet drive matches Coastline 3a77823 through entry, countersteer, grip recovery and boost', () => {
  const car = createCar(buildTrack(MIDNIGHT_LOOP));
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
    const drive = raceDrive(car, input, dt, 1, false, profile);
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

test('with Coastline’s numbers 720 wet asphalt ticks match Coastline 3a77823 Rapier supercar replay without barriers', async () => {
  const track = { ...buildTrack(MIDNIGHT_LOOP), halfWidth: 1000, wallOffset: 1100 };
  const car = createCar(track);
  Object.assign(car, { x: 0, z: 0, yaw: 0, vz: 32 });
  const physics = await createCircuitDrive(track, profile);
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

const pad = { ...buildTrack(MIDNIGHT_LOOP), halfWidth: 1000, wallOffset: 1100 };

const coastlineRuns = [
  ['launch', 0, 1, 1, '331c882b78ac7e8a4cefc2a2fcb6929ae2247e06ed8ea25f3a7bb2e94510229f'],
  ['tap', 25, 1, 1, '3d23465eaac293e7e68c5a6f3900dc7c451f3cff7d89e9fd84f700886408dcdf'],
  ['tap', 25, 1, -1, '29f0aad8d5160ebdd7771d3081f485c773ea979c20dfeb7f448cddf4950ed76a'],
  ['counter', 25, 1, 1, '34319d546214bb70a7d9fd7f2d3373d44a969355101bbe064aebd4d9acfa0abd'],
  ['brake', 25, 1, 1, '31e8b87dc4610ced4a2c6da908a1eb42c067a4b941bc18f37229870a8c84772f'],
  ['power', 15, 1, 1, '537c96748f2348016154377fa73ab747e4656ac161b09304323bc817f0804df8'],
  ['hold', 15, 0, 1, '7eddf5d4f4d6f21ef989bdfb9ff0ccef650333118a05ff46e2a9003de1e0c253'],
  ['hold', 25, 0, 1, 'ddbed5e3f757c224e845359b6378fb9557d1f92c4fcb108e6f4dc80ddb991cd7'],
  ['hold', 35, 0, 1, 'd5ef6da0af6880c3a12976d679064effccb35b33faad83ff109134b24df15c58'],
  ['hold', 45, 0, 1, 'c71edb3b3b9f762a0d71bb5136cbcdaecdec60a3e7d1e13ee0736c98f2a9e728'],
  ['hold', 15, 1, 1, 'a069db96ae780cffd90309468e2d06ba14c0e4c637128a875463d55d1b3a31ca'],
  ['hold', 25, 1, 1, 'dc0358076f4b7cff7f75b08bafb7ee01908d184c59237c9ddcf8423355419764'],
  ['hold', 35, 1, 1, '357fd9f54bd6c288bb8d0d5352f4b60e8c5cc0fe5a8f8a7614567230af3f3cbe'],
  ['hold', 45, 1, 1, '3380f223cabf714d8639e6e2ec249424fe9774b2de96021a394aeee81579d7b7'],
] as const;

for (const [entry, speed, wet, direction, expected] of coastlineRuns) {
  test(`Coastline supercar ${entry} at ${speed} m/s, wetness ${wet}, steer ${direction}`, async () => {
    const car = createCar(pad);
    Object.assign(car, { x: 0, z: 0, yaw: 0, vz: speed });
    const physics = await createCircuitDrive(pad, profile);
    const digest = createHash('sha256');
    try {
      physics.reset(car);
      for (let i = 0; i < 480; i++) {
        const steer = entry === 'launch' || i >= 300 ? 0 : entry === 'counter' && i > 86 ? -direction : direction;
        const handbrake = entry !== 'launch' && entry !== 'brake' && entry !== 'power' && i >= 30 && i < (entry === 'hold' ? 270 : 62);
        const brake = entry === 'brake' && i >= 30 && i < 55 ? 1 : 0;
        const throttle = entry === 'launch' || i < 300 ? 1 : 0;
        physics.step(car, { steer, handbrake, brake, throttle, boost: false }, pad, 1 / 120, wet);
        const pose = [car.x, car.z, car.yaw, car.vx, car.vz, car.yawRate, car.slip, car.forwardSpeed, Number(car.drifting)];
        digest.update(JSON.stringify(pose.map(value => Math.round(value * 1e6))));
      }
      assert.equal(digest.digest('hex'), expected);
    } finally {
      physics.dispose();
    }
  });
}

test('wheel heights distinguish the kerb crown from the inside asphalt in both directions', async () => {
  const track = buildTrack(MIDNIGHT_LOOP);
  const physics = await createCircuitDrive(track);
  const start = track.samples[80];
  assert.ok(start);
  try {
    for (const sign of [-1,1]) {
      const lateral = sign*(track.halfWidth+track.kerbWidth-0.92);
      const sample = physics.sampleRide(80,start.x+lateral*start.nx,start.z+lateral*start.nz,Math.atan2(start.tx,start.tz));
      assert.ok(Math.max(...sample.offsets)>0.06);
      assert.equal(Math.min(...sample.offsets),0);
      assert.equal(sample.offsets.filter(h=>h>0.06).length,2);
    }
  } finally {
    physics.dispose();
  }
});

test('a wet lap with steering, throttle and braking keeps the car on the pavement without a slide', async () => {
  const track = buildTrack(MIDNIGHT_LOOP);
  const car = createCar(track);
  const physics = await createCircuitDrive(track);
  const finish = car.distance + track.length;
  const ahead = (metres: number) => sampleAt(track,car.trackIndex+Math.round(metres/track.spacing));
  let drifting = 0;
  try {
    physics.reset(car);
    for (let tick=0;tick<120*120 && car.distance<finish;tick++) {
      const speed = car.forwardSpeed;
      let target = 37;
      for (let d=0;d<=65;d+=4) {
        const radius = 1/Math.max(0.001,Math.abs(ahead(d).curvature));
        target = Math.min(target,Math.sqrt(9.5*radius+d*15));
      }
      const look = ahead(Math.max(9,speed*1.1));
      const error = Math.atan2(look.x-car.x,look.z-car.z)-car.yaw;
      const steer = Math.max(-1,Math.min(1,Math.sin(error)*3.6-car.yawRate*0.075));
      const throttle = Math.min(1,Math.max(0,target-speed));
      const brake = Math.max(0,Math.min(1,speed-target-1));
      physics.step(car,{steer,throttle,brake,boost:false,handbrake:false},track,1/120,1);
      drifting += Number(car.drifting);
      assert.ok(!car.wallContact && physics.ride.grounded && Math.abs(car.lateral)<track.halfWidth);
    }
    assert.ok(car.distance>=finish);
    assert.equal(drifting, 0);
  } finally {
    physics.dispose();
  }
});
