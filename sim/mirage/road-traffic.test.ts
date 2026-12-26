import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mod } from '../math.ts';
import { buildTrack } from '../track.ts';
import { createVehicle, type Vehicle } from '../traffic.ts';
import { COURSE_METRES, MIRAGE_COAST } from './course.ts';
import { createRoadTraffic, isClosed, ROAD_TRAFFIC, skipClosed } from './road-traffic.ts';
import { SKY } from './sky-way.ts';
import { SWELL } from './swell.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 60;

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

test('the closed stretch covers the broken deck, the landing, the way out of the sea and the banked bend', () => {
  for (const station of [1300, 1408, 1462, 1530, 1560, 1770, SKY.merges, SWELL.from, SWELL.to]) assert.ok(isClosed(station + COURSE_METRES * 2), `${station}`);
  for (const station of [0, 700, 1180, 2594]) assert.ok(!isClosed(station), `${station}`);
  assert.equal(skipClosed(600, 9), 600);
  assert.equal(skipClosed(1500, 9), ROAD_TRAFFIC.closedTo + ROAD_TRAFFIC.pullOverMetres + 9);
});

test('two laps always hold something to pass, keep the bridge empty and never pop a car in close by', () => {
  for (const seed of [3, 11]) {
    const road = createRoadTraffic(track, seeded(seed)), traffic = road.fill(-14), before = new Map<Vehicle, number>();
    let distance = -14, longest = 0, oncoming = 0;
    while (distance < track.length * 2) {
      for (const vehicle of traffic.vehicles) before.set(vehicle, vehicle.distance);
      distance += 52 * STEP;
      road.step(traffic, distance, -1, STEP);
      const shown = traffic.vehicles.filter((vehicle) => !vehicle.hidden), ahead = shown.filter((vehicle) => vehicle.distance > distance);
      for (const vehicle of shown) {
        const moved = Math.abs(vehicle.distance - (before.get(vehicle) ?? 0));
        if (moved > 5) assert.ok(Math.abs(vehicle.distance - distance) > ROAD_TRAFFIC.chaserSpawn - 5, `appeared ${vehicle.distance - distance} away`);
        assert.ok(!isClosed(vehicle.distance), `${vehicle.distance}`);
        const station = mod(vehicle.distance, COURSE_METRES);
        if (station < ROAD_TRAFFIC.closedFrom - ROAD_TRAFFIC.pullOverMetres || station > ROAD_TRAFFIC.closedTo + ROAD_TRAFFIC.pullOverMetres) {
          assert.ok(Math.abs(Math.abs(vehicle.lateral) - ROAD_TRAFFIC.lane) < 0.01, `${vehicle.lateral}`);
        }
      }
      const at = mod(distance, COURSE_METRES);
      if (at < 900 || at > ROAD_TRAFFIC.closedTo) {
        const nearest = Math.min(...ahead.filter((vehicle) => vehicle.direction > 0).map((vehicle) => vehicle.distance - distance));
        longest = Math.max(longest, nearest);
        oncoming = Math.max(oncoming, ahead.filter((vehicle) => vehicle.direction < 0).length);
      }
    }
    assert.ok(longest < 420, `nothing to pass for ${longest} m`);
    assert.ok(oncoming >= 5);
  }
});

test('no oncoming car queues on the grid while the player is on the closed stretch', () => {
  const road = createRoadTraffic(track, seeded(7)), traffic = road.fill(1100);
  for (let distance = 1100; distance < ROAD_TRAFFIC.closedTo; distance += 60 * STEP) {
    road.step(traffic, distance, -1, STEP);
    for (const vehicle of traffic.vehicles) if (!vehicle.hidden && vehicle.direction < 0) assert.ok(vehicle.distance < ROAD_TRAFFIC.closedTo - 1, `${vehicle.distance} from ${distance}`);
  }
});

test('cars behind a stopped player stop short instead of driving through', () => {
  const road = createRoadTraffic(track, seeded(5)), traffic = road.fill(300);
  let closest = Number.POSITIVE_INFINITY, followers = 0;
  for (let i = 0; i < 60 * 60; i++) {
    road.step(traffic, 300, -ROAD_TRAFFIC.lane, STEP);
    for (const vehicle of traffic.vehicles) {
      const gap = 300 - vehicle.distance - vehicle.body.half.z;
      if (vehicle.direction < 0 || gap < 0 || gap > 60) continue;
      followers++;
      closest = Math.min(closest, gap);
    }
  }
  assert.ok(followers > 0);
  assert.ok(closest > 3, `${closest}`);
});

test('traffic stops for a car that stands across its lane, and drives on when it is gone', () => {
  const road = createRoadTraffic(track, () => 0.4), traffic = road.fill(-2000), follower = createVehicle('car', 200, -ROAD_TRAFFIC.lane, 24), oncoming = createVehicle('car', 420, ROAD_TRAFFIC.lane, 24, -1);
  traffic.vehicles.splice(0, traffic.vehicles.length, follower, oncoming);
  traffic.hazards = [{ distance: 300, lateral: -3.5, halfWidth: 2.3, halfLength: 1.2 }];
  for (let i = 0; i < 14 / STEP; i++) road.step(traffic, 100, 2, STEP);
  assert.ok(follower.distance > 285 && follower.distance < 296 && follower.pace < 0.2, `${follower.distance} ${follower.pace}`);
  assert.ok(oncoming.distance < 200, `${oncoming.distance}`);
  traffic.hazards = [];
  for (let i = 0; i < 4 / STEP; i++) road.step(traffic, 100, 2, STEP);
  assert.ok(follower.distance > 320 && follower.pace > 12, `${follower.distance} ${follower.pace}`);
});

test('a closed street takes no new cars and lets the last ones go far behind', () => {
  const road = createRoadTraffic(track, seeded(5)), traffic = road.fill(0);
  let distance = 0;
  road.close();
  const shown = (): Vehicle[] => traffic.vehicles.filter((vehicle) => !vehicle.hidden), most = shown().length;
  while (distance < track.length * 1.2) {
    const before = new Map(shown().map((vehicle) => [vehicle, vehicle.distance]));
    distance += 39 * STEP;
    road.step(traffic, distance, -1, STEP);
    for (const [vehicle, at] of before) if (vehicle.hidden) assert.ok(distance - at > ROAD_TRAFFIC.dropFar - 2, `gone ${distance - at} behind`);
    for (const vehicle of shown()) assert.ok(before.has(vehicle), 'a new car on the closed street');
  }
  assert.ok(most > 8 && shown().length < 3, `${most} at first, ${shown().length} left`);
  assert.ok(road.fill(distance).vehicles.some((vehicle) => !vehicle.hidden));
});
