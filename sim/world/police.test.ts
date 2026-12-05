import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, type CarState } from '../car.ts';
import { MALIBU } from './malibu.ts';
import { bustRate, bustShare, clearHeat, createPolice, evadeNeeded, isWrongLane, levelFor, obbOverlap, POLICE, pullOverShare, reportCrime, stepPolice, type Police, type PoliceEvent } from './police.ts';
import { roadPointAt, roadSample } from './roads.ts';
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

test('stopping next to a chasing cop at two stars gets you busted', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 200);
  reportCrime(police, 'hit-cop', true);
  reportCrime(police, 'wrecked-cop', true);
  assert.equal(police.heat.level, 2);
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

test('the arrest bar fills when you are slow next to cops and faster with more cops on you', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 200);
  reportCrime(police, 'hit-cop', true);
  const [first, second] = police.cops;
  assert.ok(first && second);
  first.x = 0; first.z = 205;
  second.x = 3; second.z = 203;
  car.speed = 6;
  assert.equal(bustRate([first], car), 1);
  assert.ok(bustRate([first, second], car) > bustRate([first], car));
  car.speed = POLICE.bustSpeed + 1;
  assert.equal(bustRate([first, second], car), 0);
  car.speed = 6;
  first.x = 40;
  second.x = 40;
  assert.equal(bustRate([first, second], car), 0);
});

test('a cruiser transfers its momentum and slows when it hits a parked coupe', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 200);
  reportCrime(police, 'hit-cop', true);
  const cop = police.cops[2];
  assert.ok(cop);
  cop.mode = 'chase';
  cop.x = 0;
  cop.z = 197.2;
  cop.yaw = 0;
  cop.speed = 20;
  stepPolice(police, world, car, STEP, sequence(3));
  assert.ok(car.vz > 9 && car.vz < 13, `${car.vz}`);
  assert.ok(cop.speed > 6 && cop.speed < 13, `${cop.speed}`);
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

test('overlapping chasing cruisers separate cleanly instead of merging into one car', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 300);
  reportCrime(police, 'hit-cop', true);
  const [first, second] = police.cops;
  assert.ok(first && second);
  first.mode = 'chase';
  second.mode = 'chase';
  first.x = 0;
  first.z = 240;
  first.yaw = 0;
  first.speed = 15;
  second.x = 0.2;
  second.z = 240;
  second.yaw = 0;
  second.speed = 15;
  stepPolice(police, world, car, STEP, sequence(9));
  const spacing = Math.hypot(second.x - first.x, second.z - first.z);
  assert.ok(spacing >= POLICE.copHalfWidth * 2 - 0.1, `expected side-by-side cops separated to ${POLICE.copHalfWidth * 2}, got ${spacing}`);

  first.x = 0;
  first.z = 240;
  first.yaw = 0;
  second.x = 0;
  second.z = 243.5;
  second.yaw = 0;
  stepPolice(police, world, car, STEP, sequence(9));
  const tailSpacing = Math.hypot(second.x - first.x, second.z - first.z);
  assert.ok(tailSpacing >= POLICE.copHalfLength * 2 - 0.1, `expected nose-to-tail cops separated to ${POLICE.copHalfLength * 2}, got ${tailSpacing}`);
  assert.equal(obbOverlap(first.x, first.z, first.yaw, POLICE.copHalfWidth, POLICE.copHalfLength, second.x, second.z, second.yaw, POLICE.copHalfWidth, POLICE.copHalfLength), null);
});

test('patrolling cops advance smoothly every step instead of jumping in discrete road-sample steps', () => {
  const police = createPolice(world);
  const cop = police.cops[0];
  assert.ok(cop);
  const car = parkedCar(-1400, -700);
  const steps: number[] = [];
  for (let i = 0; i < 12; i++) {
    stepPolice(police, world, car, STEP, sequence(11 + i));
    steps.push(Math.hypot(cop.x - cop.prevX, cop.z - cop.prevZ));
  }
  const expected = POLICE.patrolSpeed * STEP;
  for (const moved of steps) {
    assert.ok(moved > expected * 0.5 && moved < expected * 1.5, `expected smooth step near ${expected}, got ${moved}`);
  }
});

test('OBB collision prevents a cop behind the player from phasing into the trunk', () => {
  const noseHit = obbOverlap(0, 10, 0, POLICE.playerHalfWidth, POLICE.playerHalfLength, 0, 7, 0, POLICE.copHalfWidth, POLICE.copHalfLength);
  assert.ok(noseHit);
  assert.ok(noseHit.nz > 0.99 && Math.abs(noseHit.overlap - (POLICE.playerHalfLength + POLICE.copHalfLength - 3)) < 1e-6);
  const noseClear = obbOverlap(0, 10, 0, POLICE.playerHalfWidth, POLICE.playerHalfLength, 0, 10 - POLICE.playerHalfLength - POLICE.copHalfLength - 0.1, 0, POLICE.copHalfWidth, POLICE.copHalfLength);
  assert.equal(noseClear, null);

  const police = createPolice(world);
  const car = parkedCar(0, 200);
  car.yaw = 0;
  car.vx = 0;
  car.vz = 25;
  car.speed = 25;
  reportCrime(police, 'hit-cop', true);
  const cop = police.cops[2];
  assert.ok(cop);
  cop.mode = 'chase';
  cop.x = 0;
  cop.z = 196.2;
  cop.yaw = 0;
  cop.speed = 32;
  stepPolice(police, world, car, STEP, sequence(5));
  const gap = Math.hypot(car.x - cop.x, car.z - cop.z);
  assert.ok(gap >= POLICE.playerHalfLength + POLICE.copHalfLength - 0.1, `expected non-overlapping bumper gap, got ${gap}`);
  assert.equal(obbOverlap(car.x, car.z, car.yaw, POLICE.playerHalfWidth, POLICE.playerHalfLength, cop.x, cop.z, cop.yaw, POLICE.copHalfWidth, POLICE.copHalfLength), null);
});

test('level-one pursuit dispatches a single cruiser with fair acceleration and top speed', () => {
  assert.equal(POLICE.maxChasers[1], 1);
  assert.ok((POLICE.chaseSpeeds[1] ?? 0) <= 30);
  assert.ok(POLICE.accel < 11);
});

test('cruising calmly in your own lane near a patrol cop does not trigger wanted level', () => {
  const police = createPolice(world);
  const cop = police.cops[0];
  assert.ok(cop);
  const speed = POLICE.speedLimit - 8;
  const car = parkedCar(0, 0);
  const events = run(police, car, 2, (moving) => {
    const sample = roadPointAt(cop.road, cop.s + 14 * cop.dir);
    const lateral = -cop.dir * cop.road.halfWidth * POLICE.laneShare;
    moving.x = sample.x + sample.nx * lateral;
    moving.z = sample.z + sample.nz * lateral;
    moving.yaw = Math.atan2(sample.tx * cop.dir, sample.tz * cop.dir);
    moving.vx = Math.sin(moving.yaw) * speed;
    moving.vz = Math.cos(moving.yaw) * speed;
    moving.speed = speed;
    moving.forwardSpeed = speed;
  });
  assert.equal(police.heat.level, 0);
  assert.equal(events.some((event) => event.kind === 'wanted'), false);
});

test('speeding near a patrol cop flashes a one-star traffic stop', () => {
  const police = createPolice(world);
  const cop = police.cops[0];
  assert.ok(cop);
  const sample = roadPointAt(cop.road, cop.s + 16 * cop.dir);
  const lateral = -cop.dir * cop.road.halfWidth * POLICE.laneShare;
  const car = parkedCar(sample.x + sample.nx * lateral, sample.z + sample.nz * lateral);
  car.yaw = Math.atan2(sample.tx * cop.dir, sample.tz * cop.dir);
  const speed = POLICE.speedLimit + 6;
  car.vx = Math.sin(car.yaw) * speed;
  car.vz = Math.cos(car.yaw) * speed;
  car.speed = speed;
  car.forwardSpeed = speed;
  const events = stepPolice(police, world, car, STEP, sequence(17));
  assert.ok(events.some((event) => event.kind === 'wanted' && event.level === 1 && event.crime === 'speeding'));
  assert.equal(police.heat.level, 1);
});

test('wrong-lane detection flags oncoming traffic and triggers one-star enforcement near a cop', () => {
  const police = createPolice(world);
  const cop = police.cops[0];
  assert.ok(cop);
  const speed = POLICE.wrongLaneMinSpeed + 6;
  const sample = roadPointAt(cop.road, cop.s + 14 * cop.dir);
  const yaw = Math.atan2(sample.tx * cop.dir, sample.tz * cop.dir);

  const rightLane = parkedCar(sample.x - sample.nx * cop.dir * cop.road.halfWidth * POLICE.laneShare, sample.z - sample.nz * cop.dir * cop.road.halfWidth * POLICE.laneShare);
  rightLane.yaw = yaw;
  rightLane.speed = speed;
  rightLane.forwardSpeed = speed;
  assert.equal(isWrongLane(world, rightLane), false);

  const wrongLane = parkedCar(sample.x + sample.nx * cop.dir * cop.road.halfWidth * POLICE.laneShare, sample.z + sample.nz * cop.dir * cop.road.halfWidth * POLICE.laneShare);
  wrongLane.yaw = yaw;
  wrongLane.speed = speed;
  wrongLane.forwardSpeed = speed;
  assert.equal(isWrongLane(world, wrongLane), true);

  const events = run(police, wrongLane, POLICE.wrongLaneGraceSeconds + 0.15, (moving) => {
    const ahead = roadPointAt(cop.road, cop.s + 14 * cop.dir);
    const lateral = cop.dir * cop.road.halfWidth * POLICE.laneShare;
    moving.x = ahead.x + ahead.nx * lateral;
    moving.z = ahead.z + ahead.nz * lateral;
    moving.yaw = Math.atan2(ahead.tx * cop.dir, ahead.tz * cop.dir);
    moving.speed = speed;
    moving.forwardSpeed = speed;
  });
  assert.ok(events.some((event) => event.kind === 'wanted' && event.level === 1 && event.crime === 'wrong-lane'));
  assert.equal(police.heat.level, 1);
});

test('stopping for a one-star cruiser issues a ticket, clears heat, and grants grace time', () => {
  const police = createPolice(world);
  const car = parkedCar(0, 200);
  car.yaw = 0;
  reportCrime(police, 'speeding', true);
  assert.equal(police.heat.level, 1);
  const cop = police.cops[2];
  assert.ok(cop);
  cop.mode = 'chase';
  cop.x = 0;
  cop.z = 192;
  cop.yaw = 0;
  run(police, car, POLICE.pullOverSeconds * 0.5, (parked) => { parked.vx = 0; parked.vz = 0; parked.speed = 0; });
  assert.ok(pullOverShare(police) > 0.3 && pullOverShare(police) < 1, `expected partial pullover share, got ${pullOverShare(police)}`);
  const events = run(police, car, POLICE.pullOverSeconds, (parked) => { parked.vx = 0; parked.vz = 0; parked.speed = 0; });
  assert.ok(events.some((event) => event.kind === 'ticket' && event.fine === POLICE.ticketFine && event.crime === 'speeding'));
  assert.equal(police.heat.level, 0);
  assert.equal(pullOverShare(police), 0);
  assert.ok(police.heat.ticketGraceSeconds > 0);

  car.speed = POLICE.speedLimit + 10;
  car.forwardSpeed = car.speed;
  const duringGrace = stepPolice(police, world, car, STEP, sequence(21));
  assert.equal(duringGrace.some((event) => event.kind === 'wanted'), false);
  assert.equal(police.heat.level, 0);
});
