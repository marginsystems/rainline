import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, type CarState } from '../car.ts';
import { MALIBU } from './malibu.ts';
import { bustShare, clearHeat, createPolice, evadeNeeded, levelFor, POLICE, reportCrime, stepPolice, type Police, type PoliceEvent } from './police.ts';
import { roadSample } from './roads.ts';
import { buildWorld } from './world.ts';

const world = buildWorld(MALIBU);
const STEP = 1 / 60;

function sequence(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function parkedCar(x: number, z: number): CarState {
  const car = createCar(world.loopTrack);
  car.x = x;
  car.z = z;
  car.vx = 0;
  car.vz = 0;
  car.speed = 0;
  return car;
}

function run(police: Police, car: CarState, seconds: number, move?: (car: CarState) => void): PoliceEvent[] {
  const events: PoliceEvent[] = [];
  const random = sequence(7);
  for (let t = 0; t < seconds; t += STEP) {
    move?.(car);
    events.push(...stepPolice(police, world, car, STEP, random));
  }
  return events;
}

test('cops start on patrol on their roads', () => {
  const police = createPolice(world);
  assert.equal(police.cops.length, MALIBU.patrols.length);
  for (const cop of police.cops) assert.equal(cop.mode, 'patrol');
  const car = parkedCar(-1400, -700);
  run(police, car, 5);
  for (const cop of police.cops) {
    const sample = roadSample(cop.road, Math.round(cop.s / cop.road.spacing));
    assert.ok(Math.hypot(sample.x - cop.x, sample.z - cop.z) <= cop.road.halfWidth, cop.road.id);
  }
});

test('wanted levels climb with heat', () => {
  assert.equal(levelFor(0), 0);
  assert.equal(levelFor(1), 1);
  assert.equal(levelFor(5), 2);
  assert.equal(levelFor(100), 5);
});

test('ramming a patrol car makes you wanted at level one', () => {
  const police = createPolice(world);
  const cop = police.cops[2];
  assert.ok(cop);
  const car = parkedCar(cop.x - Math.sin(cop.yaw) * 8, cop.z - Math.cos(cop.yaw) * 8);
  car.vx = Math.sin(cop.yaw) * 30;
  car.vz = Math.cos(cop.yaw) * 30;
  car.speed = 30;
  const events = run(police, car, 0.5, (moving) => { moving.x += moving.vx * STEP; moving.z += moving.vz * STEP; });
  assert.ok(events.some((event) => event.kind === 'wanted' && event.level === 1 && event.crime === 'hit-cop'), JSON.stringify(events.map((event) => event.kind)));
  assert.equal(police.heat.level, 1);
});

test('crimes nobody sees do not count until you are wanted', () => {
  const police = createPolice(world);
  assert.equal(reportCrime(police, 'hit-traffic', false), null);
  assert.equal(police.heat.level, 0);
  reportCrime(police, 'hit-cop', true);
  for (let i = 0; i < 4; i++) reportCrime(police, 'hit-traffic', false);
  assert.equal(police.heat.level, 2);
});

test('a wanted driver gets chased by more cops at higher levels', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 220);
  reportCrime(police, 'hit-cop', true);
  for (let i = 0; i < 3; i++) reportCrime(police, 'wrecked-cop', true);
  run(police, car, 0.2, (moving) => { moving.speed = 30; });
  const chasing = police.cops.filter((cop) => cop.mode === 'chase').length;
  assert.equal(chasing, POLICE.maxChasers[police.heat.level]);
});

test('chasers close in on the driver', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 0);
  reportCrime(police, 'hit-cop', true);
  run(police, car, 0.1, (moving) => { moving.speed = 30; });
  const gap = (): number => Math.min(...police.cops.filter((cop) => cop.mode === 'chase').map((cop) => Math.hypot(cop.x - car.x, cop.z - car.z)));
  const before = gap();
  run(police, car, 4, (moving) => { moving.speed = 30; });
  assert.ok(gap() < before, `${gap()} from ${before}`);
});

test('stopping next to a chasing cop gets you busted', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 200);
  reportCrime(police, 'hit-cop', true);
  const cop = police.cops[2];
  assert.ok(cop);
  cop.mode = 'chase';
  cop.x = 0;
  cop.z = 206;
  const events = run(police, car, POLICE.bustSeconds + 1, (parked) => { parked.vx = 0; parked.vz = 0; parked.speed = 0; });
  assert.ok(events.some((event) => event.kind === 'busted'));
  assert.equal(police.heat.level, 0);
  assert.equal(bustShare(police), 0);
});

test('getting out of sight long enough loses the cops', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 0);
  reportCrime(police, 'hit-cop', true);
  const events = run(police, car, evadeNeeded(1) + 1, (moving) => {
    moving.speed = 30;
    for (const cop of police.cops) if (cop.mode === 'chase') { cop.x = moving.x + 400; cop.z = moving.z; cop.speed = 0; }
  });
  assert.ok(events.some((event) => event.kind === 'escaped'), JSON.stringify(events.map((event) => event.kind)));
  assert.equal(police.heat.level, 0);
});

test('clearing heat sends extra chasers away and keeps the patrol', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 0);
  reportCrime(police, 'hit-cop', true);
  for (let i = 0; i < 4; i++) reportCrime(police, 'wrecked-cop', true);
  run(police, car, 0.2, (moving) => { moving.speed = 30; });
  clearHeat(police, world, car);
  assert.ok(police.cops.length >= MALIBU.patrols.length);
  assert.ok(police.cops.every((cop) => cop.mode !== 'chase'));
});
