import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, moveAlongTrack } from '../car.ts';
import { mod } from '../math.ts';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST, STATION } from './course.ts';
import { createRivals, placeOf, RIVALS } from './rivals.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, field = createRivals(track);

test('three rivals line up just ahead of the player', () => {
  field.reset(-14, 0);
  assert.equal(field.rivals.length, 3);
  assert.equal(placeOf(field.rivals, -14), 4);
  for (const rival of field.rivals) assert.ok(rival.distance + 14 < 30 && rival.speed === 0 && Math.abs(rival.lateral) < 8);
});

test('the race stays close from 150 to 235 km/h, and every rival lands its jump on the far deck', () => {
  for (const pace of [42, 55, 65]) {
    field.reset(-14, 0);
    const rider = { distance: -14, lateral: 0, speed: 0 }, landed = new Set<number>();
    let near = 0, steps = 0;
    while (rider.distance < track.length) {
      rider.speed = Math.min(pace, rider.speed + 9 * STEP);
      rider.distance += rider.speed * STEP;
      const flying = field.rivals.map(({ airborne }) => airborne);
      field.step(rider, null, STEP);
      for (const [seat, rival] of field.rivals.entries()) {
        const station = mod(rival.distance, track.length);
        assert.ok(rival.height > -0.5, `${pace}: rival ${seat} is ${rival.height} high at ${station}`);
        if (flying[seat] && !rival.airborne && station > STATION.spanFrom && station < STATION.spanTo) landed.add(seat);
      }
      steps++;
      if (field.rivals.some((rival) => Math.abs(rival.distance - rider.distance) < 60)) near++;
    }
    assert.equal(landed.size, 3, `${pace}`);
    assert.ok(near > steps * 0.8, `${pace}: close for ${near} of ${steps} steps`);
  }
});

test('a rival beside the player keeps its side instead of cutting across', () => {
  field.reset(300, 45);
  for (const rival of field.rivals) rival.distance = 900 + rival.seat * 60;
  const [rival] = field.rivals;
  assert.ok(rival);
  Object.assign(rival, { distance: 301, lateral: -2.4, aim: 5, speed: 45 });
  const rider = { distance: 300, lateral: 0.2, speed: 45 };
  for (let i = 0; i < 180; i++) {
    rider.distance += rider.speed * STEP;
    field.step(rider, null, STEP);
    if (Math.abs(rival.distance - rider.distance) < RIVALS.halfLength * 2) assert.ok(rider.lateral - rival.lateral > RIVALS.halfWidth * 2, `${rival.lateral}`);
  }
});

test('a bump moves the rival and never hits the player hard enough to cripple the car', () => {
  const car = createCar(track);
  moveAlongTrack(car, track, 300);
  field.reset(car.distance, 0);
  const [rival] = field.rivals;
  assert.ok(rival);
  for (const other of field.rivals) other.distance = car.distance + 400 + other.seat * 40;
  Object.assign(rival, { distance: car.distance + RIVALS.halfLength * 2 - 0.3, lateral: car.lateral, speed: 20 });
  car.vx = Math.sin(car.yaw) * 50;
  car.vz = Math.cos(car.yaw) * 50;
  const height = rival.height, bump = field.bump(car, height);
  assert.ok(bump && bump.rival === rival && bump.closing > 20, `${bump?.closing}`);
  assert.ok(rival.speed > 24 && rival.stagger > 0);
  assert.ok(car.impact <= RIVALS.hitCap + 0.01, `${car.impact}`);
  assert.equal(field.bump(car, height + RIVALS.touchHeight + 1), null);
});
