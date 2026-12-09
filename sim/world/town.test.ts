import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar } from '../car.ts';
import { MALIBU } from './malibu.ts';
import { onAnyRoad, type Road } from './roads.ts';
import { bumpPedestrian, createPedestrian, createTownTraffic, crossingPoint, signalAt, SIGNAL_CYCLE, STREET_CROSSING, stepPedestrian, stepTownTraffic, TOWN, townBridge, townCrossings } from './town.ts';
import { buildWorld, pushOutOfBlocks } from './world.ts';

const world = buildWorld(MALIBU);
const crossings = townCrossings(world);
const first = crossings[0];
if (!first) throw new Error('Malibu has no signalized crossing');

test('Malibu signals cycle green, amber, all-red, walk, clearance, then green', () => {
  const phases = [TOWN.greenSeconds, TOWN.amberSeconds, TOWN.allRedSeconds, TOWN.walkSeconds, TOWN.clearSeconds];
  let at = 0;
  assert.equal(signalAt(0, 0).phase, 'green');
  for (const [index, width] of phases.entries()) {
    assert.equal(signalAt(at + width / 2, 0).phase, (['green', 'amber', 'all-red', 'walk', 'clear'] as const)[index]);
    at += width;
  }
  assert.equal(signalAt(at, 0).phase, 'green');
  assert.deepEqual(signalAt(SIGNAL_CYCLE - 2, 2), signalAt(0, 0));
});

test('walkers approach on the sidewalk and their permitted route crosses the marked lane', () => {
  for (const crossing of crossings) {
    const walker = createPedestrian(crossing, 0);
    const [near, far] = walker.route;
    assert.ok(near && far && far.needsWalk);
    assert.ok(world.blocks.every((b) => walker.route.every((p) => p.x <= b.minX || p.x >= b.maxX || p.z <= b.minZ || p.z >= b.maxZ)));
    assert.equal(onAnyRoad(world.index, (near.x + far.x) / 2, (near.z + far.z) / 2), crossing.road);
  }
});

test('crossing does not start on red or when walk is too short and a committed walker clears it', () => {
  const walker = createPedestrian(first, 0);
  const red = { phase: 'green', remaining: 4 } as const;
  for (let i = 0; i < 100; i++) stepPedestrian(walker, red, 0.1);
  const [near, far] = walker.route;
  assert.ok(near && far);
  assert.equal(walker.next, 1);
  assert.ok(Math.hypot(walker.x - near.x, walker.z - near.z) < 1e-6);
  stepPedestrian(walker, { phase: 'walk', remaining: 1 }, 0.1);
  assert.equal(walker.crossingStarted, false);
  stepPedestrian(walker, { phase: 'walk', remaining: TOWN.walkSeconds }, 0.1);
  assert.equal(walker.crossingStarted, true);
  for (let i = 0; i < 115; i++) stepPedestrian(walker, { phase: 'clear', remaining: 3.4 }, 0.1);
  assert.equal(walker.crossingStarted, false);
  assert.ok(walker.next >= 2);
});

test('a pedestrian approaching a town crossing lowers onto the shared curb landing', () => {
  const crossing = crossings.find(({ road }) => road.kind === 'street');
  assert.ok(crossing);
  const walker = createPedestrian(crossing, 0);
  assert.equal(walker.y, STREET_CROSSING.walkY);
  for (let i = 0; i < 100; i++) stepPedestrian(walker, { phase: 'green', remaining: 5 }, 0.1);
  assert.ok(Math.abs(walker.y - STREET_CROSSING.landingY) < 1e-6);
});

test('a moving car sweeps its contact shape, gives the pedestrian an impulse and respects height and recovery', () => {
  const walker = createPedestrian(first, 0);
  const car = createCar(world.loopTrack);
  car.x = walker.x + 4;
  car.z = walker.z;
  car.yaw = Math.PI / 2;
  car.vx = 22;
  assert.equal(bumpPedestrian(walker, car, walker.x - 4, car.z, 4), false);
  assert.equal(bumpPedestrian(walker, car, walker.x - 4, car.z, 0), true);
  assert.ok(walker.vx > 0 && walker.down > 0 && car.vx < 22);
  assert.ok(walker.ragdoll);
  assert.equal(bumpPedestrian(walker, car, walker.x - 4, car.z, 0), false);
  const before = walker.x;
  stepPedestrian(walker, signalAt(0, 0), 0.1);
  assert.ok(walker.x > before);
  stepPedestrian(walker, signalAt(0, 0), TOWN.fallSeconds);
  assert.equal(walker.down, 0);
  assert.equal(walker.ragdoll, null);
});

test('ambient cars brake before the crosswalk, hold through walk and roll smoothly again on green', () => {
  const cars = createTownTraffic(world);
  const road: Road = first.road;
  const car = cars.find((vehicle) => vehicle.road === road);
  assert.ok(car);
  car.s = first.s - 22;
  car.speed = TOWN.vehicleSpeed;
  car.direction = 1;
  const dt = 1 / 60;
  for (let i = 0; i < 240; i++) stepTownTraffic([car], [first], [{ phase: 'walk', remaining: 7 }], dt);
  const stop = first.s - TOWN.stopOffset - TOWN.vehicleHalfLength;
  assert.ok(Math.abs(car.s - stop) < 0.015);
  assert.ok(car.speed < 0.01 && car.braking);
  const pos = car.x;
  for (let i = 0; i < 60; i++) stepTownTraffic([car], [first], [{ phase: 'green', remaining: 7 }], dt);
  assert.ok(car.s > stop && Math.abs(car.x - pos) > 0.3);
  const player = { x: car.x + Math.sin(car.yaw) * 14, z: car.z + Math.cos(car.yaw) * 14 };
  for (let i = 0; i < 190; i++) stepTownTraffic([car], [], [], dt, player);
  assert.ok(Math.hypot(player.x - car.x, player.z - car.z) > TOWN.followingDistance - 0.3);
  assert.ok(car.braking && car.speed < 0.25);
  const facing = car.direction;
  car.s = road.length - TOWN.turnFromEnds - 0.1;
  car.speed = TOWN.turnaroundSpeed;
  stepTownTraffic([car], [], [], 0.1);
  assert.equal(car.direction, facing);
  assert.ok(car.turn > 0);
  for (let i = 0; i < 160; i++) stepTownTraffic([car], [], [], 0.03);
  assert.equal(car.direction, -facing);
});

test('the overpass leaves a drivable lane underneath and its piers are solid', () => {
  const bridge = townBridge(world);
  assert.ok(bridge);
  assert.equal(onAnyRoad(world.index, bridge.x, bridge.z), bridge.road);
  assert.equal(pushOutOfBlocks(world, bridge.x, bridge.z, 1), null);
  const [firstSupport] = TOWN.bridge.supports;
  const support = crossingPoint(bridge, bridge.road.halfWidth + firstSupport[0], 0);
  assert.ok(pushOutOfBlocks(world, support.x, support.z, 0.95));
  assert.equal(pushOutOfBlocks(world, support.x, support.z, 0.95, TOWN.bridge.clearance + 0.5), null);
});
