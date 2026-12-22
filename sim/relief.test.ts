import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack } from './car.ts';
import { createCircuitDrive } from './coastline/race.ts';
import { MIRAGE_COAST, STATION, WIDTH } from './mirage/course.ts';
import { guideAlongRails, launch, railOffset, rescueAt } from './relief.ts';
import { buildTrack, sampleAt } from './track.ts';

const track = buildTrack(MIRAGE_COAST), relief = track.relief;
const DT = 1 / 120;

test('the rails narrow onto the ramp and open again on the shore', () => {
  assert.ok(relief);
  assert.equal(railOffset(track, relief, 200), WIDTH.wall);
  assert.ok(railOffset(track, relief, STATION.rampFrom) < 5.3);
  assert.ok(railOffset(track, relief, 1600) < 4.8);
  assert.equal(railOffset(track, relief, STATION.shoreFrom + 60), WIDTH.wall);
});

test('a rail pushes the car back inside and takes away only the outward speed', () => {
  assert.ok(relief);
  const index = 200, at = sampleAt(track, index);
  const x = at.x + at.nx * 13, z = at.z + at.nz * 13, vx = at.tx * 50 + at.nx * 6, vz = at.tz * 50 + at.nz * 6;
  const guided = guideAlongRails(track, relief, index, x, z, vx, vz, 0.95);
  assert.ok(guided);
  assert.ok(Math.abs((guided.x - at.x) * at.nx + (guided.z - at.z) * at.nz - (WIDTH.wall - 0.95)) < 1e-6);
  assert.ok(Math.abs(guided.vx * at.tx + guided.vz * at.tz - 50) < 1e-6);
  assert.ok(guided.vx * at.nx + guided.vz * at.nz <= 0);
  assert.equal(guideAlongRails(track, relief, index, at.x, at.z, vx, vz, 0.95), null);
});

test('a slow and a fast launch are both aimed at the same landing spot', () => {
  assert.ok(relief);
  const slow = launch(relief, STATION.rampTo, 34, 2.9, 8, 9.81), fast = launch(relief, STATION.rampTo, 70, 2.9, 14, 9.81);
  assert.ok(slow && fast);
  assert.ok(fast.climb <= 8 && fast.gravityScale > slow.gravityScale);
  assert.equal(launch(relief, 900, 50, 0, 3, 9.81), null);
});

test('only a car that fell below the train or into the water is rescued', () => {
  assert.ok(relief);
  assert.equal(rescueAt(relief, 1600, 4.3, 4.3), null);
  assert.ok(rescueAt(relief, 1440, -3, -60));
  assert.equal(rescueAt(relief, 300, -3, 0), null);
});

test('every entry speed lands on the train and then on the shore without damage', async () => {
  for (const [speed, boost, lateral] of [[32, false, 0], [44, false, 3], [56, false, -3], [70, true, 2]] as const) {
    const car = createCar(track), drive = await createCircuitDrive(track);
    try {
      moveAlongTrack(car, track, STATION.funnelFrom);
      const at = sampleAt(track, car.trackIndex);
      car.x += at.nx * lateral;
      car.z += at.nz * lateral;
      car.vx = Math.sin(car.yaw) * speed;
      car.vz = Math.cos(car.yaw) * speed;
      car.speed = car.forwardSpeed = speed;
      drive.reset(car);
      const landings: number[] = [];
      let airborne = false, left = 0;
      for (let i = 0; i < 120 * 20 && car.progress < STATION.shoreFrom + 80; i++) {
        drive.step(car, { ...IDLE_INPUT, throttle: 1, boost }, track, DT, 0);
        assert.ok(!drive.ride.rescued, 'missed the jump at ' + speed);
        if (!airborne && !drive.ride.grounded) left = car.progress;
        if (airborne && drive.ride.grounded && car.progress - left > 30) landings.push(car.progress);
        airborne = !drive.ride.grounded;
      }
      assert.equal(landings.length, 2, 'landings at ' + speed + ': ' + landings.join());
      const [train = 0, shore = 0] = landings;
      assert.ok(train > STATION.roofFrom + 20 && train < STATION.roofTo - 120, 'train ' + train);
      assert.ok(shore > STATION.shoreFrom && shore < STATION.shoreFrom + 60, 'shore ' + shore);
      assert.equal(car.damage, 0);
    } finally {
      drive.dispose();
    }
  }
});

test('a car that stops short is put back before the ramp and stays on the same lap', async () => {
  const car = createCar(track), drive = await createCircuitDrive(track);
  try {
    moveAlongTrack(car, track, STATION.rampTo - 12);
    drive.reset(car);
    let rescued = false;
    for (let i = 0; i < 120 * 12 && !rescued; i++) {
      drive.step(car, { ...IDLE_INPUT, throttle: 0.35 }, track, DT, 0);
      rescued = drive.ride.rescued;
    }
    assert.ok(rescued);
    assert.ok(car.progress < STATION.rampFrom && car.speed > 40);
    assert.ok(Math.abs(car.distance - (car.progress - track.length)) < 1e-6);
  } finally {
    drive.dispose();
  }
});
