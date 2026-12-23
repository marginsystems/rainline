import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { wrapAngle } from '../../../sim/math.ts';
import { COURSE_METRES, STATION } from '../../../sim/mirage/course.ts';
import { readModel } from '../../render/models.ts';
import { shapeOf, type LandmarkModel } from './landmark-skin.ts';
import { STATION_GROUND } from './station-ground.ts';
import { DISH_AIM, dishGoal, dishMatrix, flightOf, PAD_YAW, STATION_LAMPS, stepDish, TRACKING_STATION, type DishState } from './tracking-station.ts';

const RATE = 1 / 60, SPEED = 62, LAPS = 5, TINY = 1e-6, NEAR = 1.2, SETTLED = 1000, TURNED = 0.3, SLIGHT = 0.02;
const file = readFileSync('public/mirage/landmarks/tracking-station.glb'), { scene } = await readModel(new Uint8Array(file).buffer, ''), model: LandmarkModel = { root: scene, pictures: {} };

function drive(each: (now: DishState, before: DishState, metres: number) => void): void {
  let state = stepDish(null, 1, 0, 0, RATE);
  for (let metres = SPEED * RATE, seconds = RATE; metres < COURSE_METRES * LAPS; metres += SPEED * RATE, seconds += RATE) {
    const before = state;
    state = stepDish(before, 1 + Math.floor(metres / COURSE_METRES), metres % COURSE_METRES, seconds, RATE);
    each(state, before, metres);
  }
}

test('the dish never jumps and never leaves its travel over five laps', () => {
  const { pace } = DISH_AIM, { lowest, highest } = TRACKING_STATION.rise;
  drive((now, before, metres) => {
    assert.ok(Math.abs(now.yaw - before.yaw) <= pace.yaw * RATE + TINY && Math.abs(now.rise - before.rise) <= pace.rise * RATE + TINY, `${metres.toFixed(0)} m`);
    assert.ok(now.rise >= lowest && now.rise <= highest, `${now.rise} at ${metres.toFixed(0)} m`);
  });
});

test('it swings to the pad along the first stretch, waits there for the launch, and lifts its head once the rocket flies', () => {
  const off: number[] = [];
  let most = 0;
  drive((now, before, metres) => {
    if (metres < STATION.tunnelFrom) off.push(Math.abs(wrapAngle(now.yaw - PAD_YAW)));
    if (metres > SETTLED && metres < STATION.rampTo) assert.ok(Math.abs(wrapAngle(now.yaw - PAD_YAW)) < DISH_AIM.scan.yaw + TINY, `${metres.toFixed(0)} m`);
    if (metres > STATION.rampTo && metres < COURSE_METRES) most = Math.max(most, now.rise);
    assert.ok(before.lap <= now.lap);
  });
  assert.ok((off[0] ?? 0) - (off.at(-1) ?? 0) > TURNED, `${off[0]} to ${off.at(-1)}`);
  assert.ok(most > DISH_AIM.padRise + 0.25, String(most));
});

test('odd laps launch, even laps land, and the first lap finds the rocket on its pad', () => {
  assert.deepEqual([flightOf(0, 30), flightOf(1, 30), flightOf(1, 1000), flightOf(2, 30), flightOf(2, 1000), flightOf(3, 1000)], [0, 0, 1, 1, 2, 3]);
  for (const lap of [0, 1, 2, 3, 4]) {
    const before = dishGoal(lap, COURSE_METRES - 0.01, 5), after = dishGoal(lap + 1, 0, 5);
    assert.ok(Math.abs(wrapAngle(after.yaw - before.yaw)) < 0.05 && Math.abs(after.rise - before.rise) < 0.05, `the dish jumps at the start of lap ${lap + 1}`);
  }
});

test('a new race puts the dish straight back to where the first lap finds it', () => {
  const late: DishState = { yaw: PAD_YAW - 1, rise: 1.2, lap: 3, station: 1700 }, { yaw } = stepDish(late, 0, 2560, 9, RATE);
  assert.ok(Math.abs(wrapAngle(yaw - PAD_YAW - DISH_AIM.wake.yaw)) <= DISH_AIM.scan.yaw + SLIGHT);
});

test('the dish stays inside the room that the terrace, the hill and the pines leave it, wherever it points', () => {
  const places = shapeOf(model, 'dish-solid').getAttribute('position'), { lowest, highest } = TRACKING_STATION.rise, { x, y, z, dish } = STATION_GROUND, place = new THREE.Vector3();
  for (let share = 0; share <= 1; share += 0.125) {
    const matrix = dishMatrix({ yaw: 0, rise: lowest + (highest - lowest) * share });
    let low = Infinity, reach = 0;
    for (let i = 0; i < places.count; i++) {
      place.fromBufferAttribute(places, i).applyMatrix4(matrix);
      low = Math.min(low, place.y - y);
      reach = Math.max(reach, Math.hypot(place.x - x, place.z - z));
    }
    assert.ok(low > dish.low && reach < dish.reach, `${low.toFixed(2)} m over the terrace, ${reach.toFixed(2)} m out`);
  }
});

test('every warning lamp and wall lamp sits on the building', () => {
  const place = new THREE.Vector3();
  for (const { part, at } of STATION_LAMPS) {
    const lamp = new THREE.Vector3(...at);
    let near = Infinity;
    for (const kind of ['solid', 'lattice']) {
      const places = shapeOf(model, `${part}-${kind}`).getAttribute('position');
      for (let i = 0; i < places.count; i++) near = Math.min(near, place.fromBufferAttribute(places, i).distanceTo(lamp));
    }
    assert.ok(near < NEAR, `${part} lamp at ${at.join(', ')}: ${near.toFixed(2)} m from anything`);
  }
});
