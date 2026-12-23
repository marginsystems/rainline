import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wrapAngle } from '../math.ts';
import { pastWall, type RoadBody } from '../world/car-contact.ts';
import { carHull } from '../world/car-hull.ts';
import { gatherUp, kickTurn, letGo, LOOSE, offTheRail, slideOn, strengthOf, type Lane, type Loose, type Mover } from './rival-loose.ts';

const STEP = 1 / 120, LANE: Lane = { tx: 0, tz: 1, lateral: -3, aim: -3, cruise: 62 };
const QUARTER = { turn: 0.3, force: 5, behind: -1.5, aside: 5 }, RUB = { turn: 0.15, force: 0.7, behind: -1.5, aside: 0.7 }, DOOR = { turn: 0.3, force: 5, behind: 0.2, aside: 5 };
const speedOf = ({ vx, vz }: Mover): number => Math.hypot(vx, vz);

function slide(car: Mover, loose: Loose, watch: () => void = () => undefined): void {
  while (loose.phase === 'slide' && loose.seconds < 8) {
    slideOn(car, loose, STEP);
    car.yaw += car.turn * STEP;
    watch();
  }
}

test('a rub leaves a rival on its line, a push on the rear quarter or any hard hit sets it loose', () => {
  assert.ok(strengthOf(RUB) * LOOSE.fromTurn < LOOSE.twitchTurn, `${strengthOf(RUB)}`);
  assert.ok(strengthOf(DOOR) < 1, `${strengthOf(DOOR)}`);
  assert.ok(strengthOf(QUARTER) >= 1, `${strengthOf(QUARTER)}`);
  assert.ok(strengthOf({ ...DOOR, force: LOOSE.fromForce + 2 }) > 1);
  assert.ok(strengthOf({ turn: 1.2, force: 3, behind: 1.6, aside: 3 }) > 1);
});

test('the rear quarter always turns the car, the same way the hit did, within what a car can do', () => {
  assert.equal(kickTurn(0.4, QUARTER), LOOSE.quarter.turn);
  assert.equal(kickTurn(-0.4, QUARTER), -LOOSE.quarter.turn);
  assert.equal(kickTurn(-9, QUARTER), -LOOSE.mostTurn);
  assert.equal(kickTurn(0.4, DOOR), 0.4);
});

test('a small step of the tail is caught again without losing the race', () => {
  const car: Mover = { yaw: 0, vx: 0, vz: 45, turn: 0.46 }, loose = letGo(0.55, true);
  slide(car, loose);
  assert.ok(loose.seconds < 1 && loose.most < 0.6, `${loose.most} after ${loose.seconds} s`);
  assert.ok(speedOf(car) > 40, `${speedOf(car)}`);
});

test('a spinning car turns past a right angle, only ever slows down, and ends rolling or stopped', () => {
  for (const [strength, turn] of [[1, 1.7], [1.3, -1.7], [1.6, 3]] as const) {
    const car: Mover = { yaw: 0, vx: 0, vz: 45, turn }, loose = letGo(strength, true);
    let speed = speedOf(car);
    slide(car, loose, () => {
      assert.ok(speedOf(car) < speed + 0.02, `${speed} grows to ${speedOf(car)}`);
      speed = speedOf(car);
    });
    assert.ok(loose.most > Math.PI / 2 && loose.most >= loose.least * 0.95, `${strength} turned ${loose.most}`);
    assert.ok(loose.seconds <= LOOSE.longest + STEP, `${loose.seconds}`);
    assert.ok(Math.abs(car.turn) <= LOOSE.mostTurn);
  }
});

test('a car that faces backwards turns round with wheelspin and drives off along the road', () => {
  for (const yaw of [3, -2.4, 1.6, 0.2]) {
    const car: Mover = { yaw, vx: 0, vz: 0, turn: 0 }, loose = { ...letGo(1.2, true), phase: 'gather' as const };
    let seconds = 0, spun = 0, ready = false, turned = 0;
    while (!ready && seconds < 8) {
      const before = car.yaw;
      ready = gatherUp(car, loose, LANE, STEP);
      car.yaw += car.turn * STEP;
      turned = Math.max(turned, Math.abs(wrapAngle(car.yaw - before)));
      spun = Math.max(spun, loose.rear);
      seconds += STEP;
    }
    assert.ok(ready && seconds < 4, `${yaw} took ${seconds} s`);
    assert.ok(Math.abs(wrapAngle(car.yaw)) < LOOSE.join.heading + 0.05 && car.vz > LOOSE.join.speed - 1, `${car.yaw} ${car.vz}`);
    assert.ok(spun > 0.4 && turned < LOOSE.gather.turn * STEP * 1.01, `${spun} ${turned}`);
  }
});

test('the rail throws the corner that hits it back and never lets the body through', () => {
  for (const [yaw, turn] of [[0, 0], [0.7, 1.5], [1.6, -2], [2.8, 3]] as const) {
    const room = 8.8, car: RoadBody = { hull: carHull('strada'), mass: 1450, inertia: 1450 * 1.76, low: 0, from: { x: 0, z: 0, yaw }, x: 5.6, z: 0, yaw, vx: 9, vz: 30, turn, corridor: { x: 0, z: 0, tx: 0, tz: 1, bend: 0, room, outline: true } };
    let hardest = 0, energy = car.vx ** 2 + car.vz ** 2 + 1.76 * car.turn ** 2;
    for (let i = 0; i < 1 / STEP; i++) {
      car.x += car.vx * STEP;
      car.z += car.vz * STEP;
      car.yaw += car.turn * STEP;
      const touch = offTheRail(car), next = car.vx ** 2 + car.vz ** 2 + 1.76 * car.turn ** 2;
      hardest = Math.max(hardest, touch?.force ?? 0);
      assert.ok((pastWall(car)?.over ?? 0) < 0.0005, `${pastWall(car)?.over}`);
      assert.ok(next <= energy + 1e-6, `${energy} grows to ${next}`);
      energy = next;
    }
    assert.ok(hardest > 5 && car.vx < 3, `${hardest} ${car.vx}`);
  }
});
