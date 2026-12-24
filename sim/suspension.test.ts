import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSuspension, resetSuspension, stepSuspension, SUSPENSION, wheelRoadOffset } from './suspension.ts';

const wheels = [{ x: -0.8, z: 1.3, rear: false }, { x: 0.8, z: 1.3, rear: false }, { x: -0.8, z: -1.3, rear: true }, { x: 0.8, z: -1.3, rear: true }];
const parked = { longAccel: 0, latAccel: 0, speed: 0, distance: 0, onRoad: true };

test('braking dives the nose and turning loads the outside, with less motion on sport dampers', () => {
  const stock = createSuspension(wheels), sport = createSuspension(wheels);
  const load = { ...parked, longAccel: -10, latAccel: 9, speed: 14 };
  const offset = new Float32Array(4);
  for (let i = 0; i < 120; i++) {
    stepSuspension(stock, load, 1 / 120);
    stepSuspension(sport, load, 1 / 120, { grounded: true, sport: true, landingSpeed: 0, offsets: offset });
  }
  assert.ok(stock.pitch.x > 0.04 && stock.roll.x > 0.05 && stock.heave.x < 0);
  assert.ok(sport.pitch.x > 0 && sport.pitch.x < stock.pitch.x * 0.75);
  assert.ok(sport.roll.x > 0 && sport.roll.x < stock.roll.x * 0.75);
  assert.ok(Math.abs(sport.heave.x) < Math.abs(stock.heave.x));
});

test('a sport car leans less than four degrees in the hardest drift, so its tyres stay under the arches', () => {
  const sport = createSuspension(wheels), ride = { grounded: true, sport: true, landingSpeed: 0, offsets: new Float32Array(4) };
  for (let i = 0; i < 120; i++) stepSuspension(sport, { ...parked, latAccel: 48, speed: 54 }, 1 / 120, ride);
  assert.ok(sport.roll.x > 0.04 && sport.roll.x < 0.07, String(sport.roll.x));
});

test('wheel travel responds to an individual pothole and hangs during a jump', () => {
  const car = createSuspension(wheels);
  const ride = { grounded: true, sport: false, landingSpeed: 0, offsets: Float32Array.of(-0.065, 0, 0, 0) };
  stepSuspension(car, parked, 0.2, ride);
  assert.ok((car.travel[0]?.x ?? 0) < -0.055);
  assert.equal(car.travel[1]?.x, 0);
  assert.ok(car.roll.x > 0 && car.pitch.x > 0);
  ride.grounded = false;
  stepSuspension(car, parked, 0.3, ride);
  for (const wheel of car.travel) assert.ok(Math.abs(wheel.x - SUSPENSION.wheelDroop) < 0.003);
  ride.grounded = true;
  ride.offsets.fill(0);
  ride.landingSpeed = 9;
  stepSuspension(car, parked, 0.045, ride);
  assert.ok(car.heave.x < -0.02);
  ride.landingSpeed = 0;
  stepSuspension(car, parked, 1, ride);
  assert.ok(Math.abs(car.heave.x) < 0.002);
  resetSuspension(car);
  assert.ok(car.travel.every(({ x, v }) => x === 0 && v === 0));
});

test('a wheel on the same slope as the body needs no extra travel', () => {
  assert.ok(Math.abs(wheelRoadOffset(1.3, 2.4, 0.35, 2.4 - Math.sin(0.35) * 1.3)) < 1e-10);
  assert.equal(wheelRoadOffset(-1.3, 0, 0, -0.06), -0.06);
});

test('circuit droop stays below the airborne chassis and lands on uneven ground', () => {
  const car = createSuspension(wheels);
  const ride = { grounded:false, sport:true, landingSpeed:0, bodyY:0.6, offsets:Float32Array.of(0.07,0,0.07,0) };
  stepSuspension(car,parked,1/120,ride);
  assert.equal(car.heave.x,ride.bodyY);
  for (const w of car.travel) assert.ok(Math.abs(w.x-car.heave.x-SUSPENSION.wheelDroop)<1e-6);
  ride.bodyY = 0.09;
  stepSuspension(car,parked,1/120,ride);
  assert.equal(car.travel[0]?.x,ride.offsets[0]);
  assert.ok((car.travel[1]?.x ?? 0)>0);
  ride.grounded = true;
  ride.bodyY = 0.035;
  for (let i=0;i<120;i++) stepSuspension(car,parked,1/120,ride);
  assert.deepEqual(car.travel.map(w=>w.x),Array.from(ride.offsets));
});
