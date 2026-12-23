import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepInside, meetAll, partAll, pastWall, type Corridor, type RoadBody } from './car-contact.ts';
import { carHull, overlapOf } from './car-hull.ts';

const STEP = 1 / 120, DEEPEST = 0.0005, MASS = 1450, INERTIA = MASS * 1.76;

type Extra = Partial<Pick<RoadBody, 'mass' | 'inertia' | 'corridor' | 'turn' | 'low'>>;

const body = (id: string, x: number, z: number, yaw: number, vx: number, vz: number, extra: Extra = {}): RoadBody => ({ hull: carHull(id), mass: MASS, inertia: INERTIA, low: 0, from: { x, z, yaw }, x, z, yaw, vx, vz, turn: 0, ...extra });
const wall = (room: number): Corridor => ({ x: 0, z: 0, tx: 0, tz: 1, bend: 0, room, outline: true });
const energy = (cars: readonly RoadBody[]): number => cars.reduce((sum, { mass, inertia, vx, vz, turn }) => sum + (mass * (vx * vx + vz * vz) + inertia * turn * turn) / 2, 0);

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function move(car: RoadBody): void {
  Object.assign(car.from, { x: car.x, z: car.z, yaw: car.yaw });
  car.x += car.vx * STEP;
  car.z += car.vz * STEP;
  car.yaw += car.turn * STEP;
  keepInside(car);
}

function deepestOf(cars: readonly RoadBody[]): number {
  let deepest = 0;
  cars.forEach((a, i) => { for (const b of cars.slice(i + 1)) deepest = Math.max(deepest, overlapOf(a.hull, a, b.hull, b)?.depth ?? 0); });
  return deepest;
}

function drive(cars: readonly RoadBody[], seconds: number, steer: (car: RoadBody) => void = () => undefined): { readonly deepest: number; readonly touched: number; readonly past: number } {
  let deepest = 0, touched = 0, past = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < seconds / STEP; i++) {
    for (const car of cars) {
      steer(car);
      move(car);
    }
    if (meetAll(cars, () => true, STEP).length > 0) touched++;
    deepest = Math.max(deepest, deepestOf(cars));
    for (const car of cars) past = Math.max(past, pastWall(car)?.over ?? past);
  }
  return { deepest, touched, past };
}

const straighten = (car: RoadBody): void => { car.turn += (-car.yaw * 40 - car.turn * 12) * STEP; };

test('300 random hits from every side at 2 to 60 m/s never sink in, keep the momentum and add no energy', () => {
  const random = seeded(7);
  for (let round = 0; round < 300; round++) {
    const speed = 2 + 58 * random(), way = random() * Math.PI * 2, aim = (random() - 0.5) * 4, px = Math.cos(way), pz = Math.sin(way);
    const b = body('strada', 0, 0, (random() - 0.5) * 0.4, 0, 45), a = body('player', px * 5.2 - pz * aim, pz * 5.2 + px * aim, random() * Math.PI * 2, -px * speed, 45 - pz * speed, { turn: (random() - 0.5) * 2 });
    const cars = [a, b], sumX = a.vx + b.vx, sumZ = a.vz + b.vz;
    let met = false;
    for (let i = 0; i < 1.5 / STEP && Math.hypot(a.x - b.x, a.z - b.z) < 14; i++) {
      cars.forEach(move);
      const before = energy(cars), knocks = meetAll(cars, () => true, STEP);
      met ||= knocks.length > 0;
      assert.ok(energy(cars) <= before * (1 + 1e-9), `hit ${round} adds energy`);
      assert.ok(deepestOf(cars) < DEEPEST, `hit ${round} is ${deepestOf(cars)} m deep`);
    }
    assert.ok(met, `hit ${round} went through`);
    assert.ok(Math.hypot(a.vx + b.vx - sumX, a.vz + b.vz - sumZ) < 1e-6, `hit ${round} loses momentum`);
  }
});

test('side by side for five seconds the doors rub without sinking in', () => {
  const player = body('player', 2.4, 0.4, 0, 0, 50), rival = body('strada', 0, 0, 0, 0, 50);
  const { deepest, touched } = drive([player, rival], 5, (car) => {
    straighten(car);
    if (car === player) car.vx -= 9 * STEP;
  });
  assert.ok(touched > 100 && deepest < DEEPEST, `${touched} ${deepest}`);
  assert.ok(player.x > rival.x);
});

test('a corner pushed into a door stops at the door and turns the other car', () => {
  const player = body('player', 4, -3, -0.35, -6, 52), rival = body('strada', 0, 0, 0, 0, 50), { deepest, touched } = drive([player, rival], 1);
  assert.ok(touched > 0 && deepest < DEEPEST, `${touched} ${deepest}`);
  assert.ok(Math.abs(rival.turn) > 0.3 && rival.vx < -1, `${rival.turn} ${rival.vx}`);
});

test('a nose in a tail pushes straight on', () => {
  const player = body('player', 0, -8, 0, 0, 62), rival = body('strada', 0, 0, 0, 0, 50), { deepest } = drive([player, rival], 1);
  assert.ok(deepest < DEEPEST);
  assert.ok(rival.vz > 55 && player.vz < 57 && player.vz < rival.vz, `${player.vz} ${rival.vz}`);
  assert.ok(Math.abs(rival.turn) < 0.05 && Math.abs(rival.x) < 0.05);
});

test('a rival pinned against the rail stays between the rail and the player', () => {
  const rival = body('strada', 0, 0, 0, 0, 50, { corridor: wall(1.2) }), player = body('player', 2.4, 0.4, 0, -1, 50);
  const { deepest, touched, past } = drive([player, rival], 4, (car) => {
    straighten(car);
    if (car === player) car.vx -= 9 * STEP;
  });
  assert.ok(touched > 100 && deepest < DEEPEST, `${touched} ${deepest}`);
  assert.ok(past < 0.001, `${past} m into the rail`);
});

test('three cars abreast against the rail come apart in the same tick', () => {
  const inner = body('strada', 0, -0.4, 0, 0, 50, { corridor: wall(1.15) }), middle = body('strada', 2.3, 0, 0, 0, 50), outer = body('player', 4.8, 0.3, 0, -3, 50);
  const { deepest, touched, past } = drive([outer, middle, inner], 3, (car) => {
    straighten(car);
    if (car === outer) car.vx -= 9 * STEP;
  });
  assert.ok(touched > 100 && deepest < DEEPEST && past < 0.001, `${touched} ${deepest} ${past}`);
});

test('a heavy bus hardly moves when a car hits it', () => {
  const player = body('player', 0.4, -20, 0, 0, 60), bus = body('bus', 0, 0, 0, 0, 15, { mass: 11000, inertia: 11000 * 9.6 }), { deepest } = drive([player, bus], 0.6);
  assert.ok(deepest < DEEPEST && bus.vz < 23 && player.vz < 25, `${bus.vz} ${player.vz}`);
});

test('stacked cars are only pulled apart', () => {
  const a = body('player', 0.4, 0.2, 0, 0, 0), b = body('strada', 0, 0, 0, 0, 0);
  partAll([[a, b]]);
  assert.ok(deepestOf([a, b]) < DEEPEST);
  assert.deepEqual([a.vx, a.vz, b.vx, b.vz], [0, 0, 0, 0]);
});
