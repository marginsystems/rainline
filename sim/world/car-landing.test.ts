import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VEHICLE_PHYS } from '../coastline/spec.ts';
import { COURSE_RELIEF, JUMP } from '../mirage/course.ts';
import type { RoadBody } from './car-contact.ts';
import { carHull } from './car-hull.ts';
import { climbOf, heightGap, LANDING, landOn, roofOf } from './car-landing.ts';

const STEP = 1 / 120;

const body = (model: string, z: number, low: number, vz = 0): RoadBody => ({ hull: carHull(model), mass: 1500, inertia: 4200, low, corridor: null, from: { x: 0, z, yaw: 0 }, x: 0, z, yaw: 0, vx: 0, vz, turn: 0 });

test('cars on different decks have a gap between them, whichever is on top', () => {
  assert.ok(heightGap(body('player', 0, 0), body('ostro', 0, 0.7)) < 0);
  assert.ok(heightGap(body('player', 0, 0), body('ostro', 0, 1.4)) > 0);
  assert.ok(heightGap(body('player', 0, 1.4), body('ostro', 0, 0)) > 0);
});

test('a car that comes down on another one rests on its roof, bounces a little and pushes it on', () => {
  const under = body('libeccio', 4, 0, 40), over = body('player', 0.2, roofOf(under) - 0.03, 46), landed = landOn(over, under, (car) => car === over ? -5 : -1);
  assert.ok(landed?.lift && landed.knock);
  assert.equal(landed.over, over);
  assert.ok(landed.lift.y > roofOf(under) && landed.lift.y < roofOf(under) + 0.01, `${landed.lift.y}`);
  assert.ok(landed.lift.climb > -1 && landed.lift.climb < 0.5, `${landed.lift.climb}`);
  assert.ok(landed.knock.force >= 4 * LANDING.share, `${landed.knock.force}`);
  assert.ok(under.vz > 40 && over.vz < 46 && under.vz >= over.vz, `${under.vz} ${over.vz}`);
});

test('the car on top is found when it is the second of the two', () => {
  const under = body('player', 0, 0, 40), over = body('ponente', 1, roofOf(under) - 0.02, 40), landed = landOn(under, over, () => 0);
  assert.equal(landed?.over, over);
  assert.equal(landed?.knock, null);
});

test('a car beside, high above or deep inside another one is left alone', () => {
  const under = body('ostro', 0, 0), roof = roofOf(under), still = (): number => 0;
  assert.equal(landOn(body('player', 9, roof - 0.02), under, still), null);
  assert.equal(landOn(body('player', 0, roof + LANDING.near * 2), under, still), null);
  assert.equal(landOn(body('player', 0, 0), under, still), null);
  assert.equal(landOn(body('player', 0, roof + LANDING.near / 2), under, still)?.lift, null);
});

test('a car that is moved to another place has no climb', () => {
  assert.equal(climbOf(3, undefined, STEP), 0);
  assert.equal(climbOf(12, 3, STEP), 0);
  assert.ok(Math.abs(climbOf(3, 3.05, STEP) + 6) < 1e-6);
});

test('even the fastest fall the course allows counts as a fall', () => {
  let highest = 0;
  for (let station = 0; station < 2595; station += 5) highest = Math.max(highest, COURSE_RELIEF.height(station, 0, 0));
  const fastest = Math.sqrt(2 * VEHICLE_PHYS.earthGravity * JUMP.gravityScale[1] * (highest + JUMP.climb ** 2 / (2 * VEHICLE_PHYS.earthGravity * JUMP.gravityScale[0]) + 6.4));
  assert.ok(Math.abs(climbOf(0, fastest * STEP, STEP) + fastest) < 1e-6, `${fastest}`);
});
