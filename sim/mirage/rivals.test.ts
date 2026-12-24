import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mod } from '../math.ts';
import { buildTrack } from '../track.ts';
import { pastWall } from '../world/car-contact.ts';
import { carHull } from '../world/car-hull.ts';
import { MIRAGE_COAST, STATION } from './course.ts';
import { paradeSpeed } from './race-end.ts';
import { createRivals, placeOf, RIVALS, roomOf } from './rivals.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 120, field = createRivals(track), TOUCH = 0.0005;

test('three rivals line up just ahead of the player', () => {
  field.reset(-14, 0);
  assert.equal(field.rivals.length, 3);
  assert.equal(placeOf(field.rivals, -14), 4);
  for (const rival of field.rivals) assert.ok(rival.distance + 14 < 30 && rival.speed === 0 && Math.abs(rival.lateral) < 8);
});

test('the room a rival takes on the road grows evenly while it turns, up to its whole length', () => {
  const turn = 0.002;
  for (const model of ['ostro', 'libeccio', 'ponente']) {
    const hull = carHull(model), straight = roomOf(hull, RIVALS.slideMax), sideways = roomOf(hull, Math.PI / 2);
    assert.deepEqual(straight, { halfWidth: RIVALS.halfWidth, halfLength: RIVALS.halfLength });
    assert.ok(sideways.halfWidth > 2.2 && sideways.halfLength < 1.2, `${model}: ${sideways.halfWidth} by ${sideways.halfLength}`);
    let last: ReturnType<typeof roomOf> = straight;
    for (let yaw = 0; yaw < Math.PI; yaw += turn) {
      const room = roomOf(hull, yaw);
      assert.ok(Math.abs(room.halfWidth - last.halfWidth) < 0.012 && Math.abs(room.halfLength - last.halfLength) < 0.012, `${model} at ${yaw}`);
      last = room;
    }
  }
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

test('a rival leaves the open bridge nose up and never snaps to another tilt', () => {
  const from = STATION.rampFrom - 100, tilt = { perStep: 0.01, down: 0.1, up: -0.09 };
  for (const pace of [50, 65]) {
    field.reset(from, pace);
    const rider = { distance: from, lateral: 0, speed: pace }, flown = new Map<number, number>();
    while (rider.distance < STATION.spanTo) {
      const before = field.rivals.map(({ pitch }) => pitch);
      rider.distance += pace * STEP;
      field.step(rider, null, STEP);
      for (const [seat, rival] of field.rivals.entries()) {
        const turned = Math.abs(rival.pitch - (before[seat] ?? 0));
        assert.ok(turned < tilt.perStep && rival.pitch < tilt.down, `${pace}: rival ${seat} turns ${turned} to ${rival.pitch} at ${rival.distance}`);
        if (rival.airborne) flown.set(seat, Math.min(flown.get(seat) ?? 0, rival.pitch));
      }
    }
    assert.equal(flown.size, field.rivals.length);
    for (const steepest of flown.values()) assert.ok(steepest < tilt.up, `${pace}: ${steepest}`);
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

function spinAt(station: number, speed: number, way: number) {
  const [rival] = field.rivals, rider = { distance: station - 40, lateral: 3, speed };
  if (!rival) throw new Error('No rival');
  field.reset(rider.distance, speed);
  for (const other of field.rivals) other.distance = station + other.seat * 300;
  Object.assign(rival, { lateral: -3, aim: -3 });
  for (let i = 0; i < 6; i++) field.step(rider, null, STEP);
  field.letLoose(rival, 1.4, true);
  rival.body.turn += way * 2.5;
  rival.body.vx += way * 3 * Math.cos(rival.body.yaw);
  rival.body.vz -= way * 3 * Math.sin(rival.body.yaw);
  const { returns } = rival;
  let away = 0, past = -9, turned = 0, jump = 0, lowest = 9, behind = 0, seconds = 0;
  while (seconds < 14 && (away === 0 || seconds < away + 2)) {
    const { x, z } = rival.body, was = rival.returns;
    rider.distance += speed * STEP;
    field.step(rider, null, STEP);
    seconds += STEP;
    turned = Math.max(turned, rival.loose?.most ?? 0);
    lowest = Math.min(lowest, rival.height);
    if (rival.returns === was) jump = Math.max(jump, Math.hypot(rival.body.x - x, rival.body.z - z));
    else behind = rider.distance - rival.distance;
    if (!rival.sunk) past = Math.max(past, pastWall(rival.body)?.over ?? past);
    if (!rival.loose && away === 0) away = seconds;
  }
  return { away, past, turned, jump, lowest, behind, fell: rival.returns - returns, speed: rival.speed };
}

test('a rival hit again while it gathers itself still counts for the player who set it loose, but only once', () => {
  const [rival] = field.rivals;
  assert.ok(rival);
  field.reset(300, 45);
  const first = field.letLoose(rival, 1.4, true);
  assert.equal(field.letLoose(rival, 1.6, false), first);
  assert.ok(first.byPlayer && first.strength === 1.6);
  first.phase = 'gather';
  const again = field.letLoose(rival, 1.2, false);
  assert.ok(again !== first && again.phase === 'slide' && again.byPlayer && again.strength === 1.2);
  Object.assign(again, { phase: 'gather', called: true });
  assert.equal(field.letLoose(rival, 1.2, false).byPlayer, false);
  field.reset(300, 45);
});

test('a rival that bounces off the rail swings back without a snap of its nose', () => {
  const [rival] = field.rivals;
  assert.ok(rival);
  for (const side of [-1, 1]) {
    field.reset(300, 50);
    Object.assign(rival, { lateral: side * 10.9, latVel: side * 9, aim: side * 10.9 });
    let rubs = 0, turn = 0;
    for (let i = 0; i < 90; i++) {
      field.step({ distance: rival.distance - 60, lateral: 0, speed: 50 }, null, STEP);
      rubs += field.grazes.length;
      if (i > 1) turn = Math.max(turn, Math.abs(rival.body.turn));
    }
    assert.ok(rubs > 0 && turn < 3, `${rubs} rubs, turning at ${turn}`);
  }
});

test('a rival that is knocked loose spins inside the road, moves without a jump and drives on', () => {
  for (const [station, speed, way] of [[300, 45, 1], [900, 50, -1], [1470, 58, 1], [1560, 55, -1], [2200, 45, 1]] as const) {
    const { away, past, turned, jump, lowest, fell, speed: after } = spinAt(station, speed, way);
    assert.ok(turned > Math.PI / 2, `${station}: turned ${turned}`);
    assert.ok(away > 1 && away < 7, `${station}: back after ${away} s`);
    assert.ok(past < TOUCH, `${station}: ${past} m past the rail`);
    assert.ok(jump < speed * STEP + 0.05, `${station}: moved ${jump} m in one step`);
    assert.ok(fell === 0 && lowest > -0.5 && after > 15, `${station}: ${fell} ${lowest} ${after}`);
  }
});

test('a rival that spins on the ramp misses the far deck, falls, and comes back out of sight behind the player', () => {
  for (const [station, speed, way] of [[1385, 40, 1], [1370, 50, -1]] as const) {
    const { past, lowest, behind, fell, speed: after } = spinAt(station, speed, way);
    assert.equal(fell, 1, `${station}`);
    assert.ok(lowest < -5 && past < TOUCH, `${station}: ${lowest} ${past}`);
    assert.ok(behind > 120 && after > 30, `${station}: ${behind} m behind at ${after} m/s`);
  }
});

test('when the player is home the others race on to the line, ease off behind it and keep their distance', () => {
  field.reset(track.length - 400, 50);
  for (const rival of field.rivals) rival.distance += [-80, 0, -140][rival.seat] ?? 0;
  const goal = track.length, rider = { distance: goal - 400, lateral: -4.6, speed: 50 }, crossing = new Map<number, number>();
  while (rider.distance < goal) {
    rider.distance += rider.speed * STEP;
    field.step(rider, null, STEP);
  }
  field.retire(goal);
  let hardest = 0, nearest = 999;
  for (let i = 0; i < 40 / STEP; i++) {
    const before = field.rivals.map(({ speed }) => speed), at = mod(rider.distance, track.length);
    rider.speed = Math.max(paradeSpeed(at), rider.speed - 3.4 * STEP);
    rider.distance += rider.speed * STEP;
    field.step(rider, null, STEP);
    for (const [seat, rival] of field.rivals.entries()) {
      if (rival.distance > goal && !crossing.has(seat)) crossing.set(seat, rival.speed);
      if (i * STEP > 1 && at < 1000) hardest = Math.max(hardest, ((before[seat] ?? 0) - rival.speed) / STEP);
      if (i * STEP > 25) nearest = Math.min(nearest, Math.abs(rival.distance - rider.distance));
      assert.ok(rival.speed > 20, `${seat} stands at ${mod(rival.distance, track.length)}`);
    }
  }
  assert.ok([...crossing.values()].every((speed) => speed > 38) && crossing.size === 3, `${[...crossing.values()]}`);
  assert.ok(hardest < 8 && nearest > 30, `${hardest} m/s2, ${nearest} m`);
  field.reset(-14, 0);
  assert.ok(field.rivals.every(({ retired }) => retired === 0));
});
