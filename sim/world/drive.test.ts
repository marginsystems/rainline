import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, driveCar, IDLE_INPUT, STOCK_HANDLING, type CarHandling, type CarInput } from '../car.ts';
import { CITY_HANDLING, collideCar, createAir, DRIVE, placeCar, stepFreeCar } from './drive.ts';
import { MALIBU } from './malibu.ts';
import { buildWorld } from './world.ts';

const world = buildWorld(MALIBU);
const STEP = 1 / 120;
const FLOOR_IT: CarInput = { ...IDLE_INPUT, throttle: 1 };

function run(seconds: number, input: CarInput, x: number, z: number, yaw: number) {
  const car = createCar(world.loopTrack);
  const air = createAir();
  placeCar(car, air, x, z, yaw);
  let airborne = 0, highest = 0, landed = 0;
  for (let t = 0; t < seconds; t += STEP) {
    stepFreeCar(car, air, input, world, STEP);
    if (air.airborne) airborne += STEP;
    highest = Math.max(highest, air.y);
    landed = Math.max(landed, air.landed);
  }
  return { car, air, airborne, highest, landed };
}

test('the car drives down Main Street on the road', () => {
  const { car, air } = run(4, FLOOR_IT, 0, 300, Math.PI);
  assert.ok(car.z < 260, `z ${car.z}`);
  assert.ok(car.speed > 20);
  assert.equal(air.surface, 'road');
  assert.ok(car.onRoad);
});

test('a building stops the car and hurts it', () => {
  const block = world.blocks.find((candidate) => candidate.kind === 'tower');
  assert.ok(block);
  const z = (block.minZ + block.maxZ) / 2;
  const { car } = run(5, FLOOR_IT, block.minX - 60, z, Math.PI / 2);
  assert.ok(car.x < block.minX, `x ${car.x} went through ${block.minX}`);
  assert.ok(car.damage > 0);
});

test('driving over the beach ramp at speed launches the car', () => {
  const ramp = MALIBU.ramps[0];
  assert.ok(ramp);
  const fx = Math.sin(ramp.yaw), fz = Math.cos(ramp.yaw);
  const car = createCar(world.loopTrack);
  const air = createAir();
  placeCar(car, air, ramp.x - fx * 60, ramp.z - fz * 60, ramp.yaw);
  car.vx = fx * 32;
  car.vz = fz * 32;
  let airborne = 0, highest = 0;
  for (let t = 0; t < 4; t += STEP) {
    stepFreeCar(car, air, FLOOR_IT, world, STEP);
    if (air.airborne) airborne += STEP;
    highest = Math.max(highest, air.y);
  }
  assert.ok(airborne > 0.6, `airborne ${airborne}`);
  assert.ok(highest > ramp.height, `highest ${highest}`);
  assert.equal(air.airborne, false);
  assert.equal(air.y, 0);
});

test('the sand is slower than the road', () => {
  const road = run(4, FLOOR_IT, -700, 527, Math.PI / 2).car.speed;
  const sand = run(4, FLOOR_IT, -100, 610, -Math.PI / 2).car.speed;
  assert.ok(sand < road * 0.8, `sand ${sand} road ${road}`);
});

test('driving into the sea counts time in the water', () => {
  const { air, car } = run(3, FLOOR_IT, 100, 640, 0);
  assert.equal(air.surface, 'water');
  assert.ok(air.waterSeconds > 0.5);
  assert.ok(car.speed < 15);
});

test('the car follows the coast loop so traffic knows where it is', () => {
  const { car } = run(1, IDLE_INPUT, 0, 520, Math.PI / 2);
  assert.ok(Math.abs(car.lateral) < 1, `lateral ${car.lateral}`);
});

function handbrakeTurn(handling: CarHandling): { speed: number; turned: number; swung: number } {
  const car = createCar(world.loopTrack);
  car.yaw = 0;
  car.vx = 0;
  car.vz = 32;
  const input: CarInput = { ...IDLE_INPUT, steer: 1, handbrake: true };
  for (let t = 0; t < 1.2; t += STEP) driveCar(car, input, false, STEP, { handling });
  return { speed: Math.hypot(car.vx, car.vz), turned: Math.abs(Math.atan2(car.vx, car.vz)), swung: Math.abs(car.yaw) };
}

test('a handbrake turn at city speed scrubs speed and swings the car round much more than the circuit handling', () => {
  const circuit = handbrakeTurn(STOCK_HANDLING);
  const city = handbrakeTurn(CITY_HANDLING);
  assert.ok(city.speed < circuit.speed * 0.6, `${city.speed} vs ${circuit.speed}`);
  assert.ok(city.turned > circuit.turned * 1.5, `${city.turned} vs ${circuit.turned}`);
  assert.ok(city.swung > circuit.swung * 1.3, `${city.swung} vs ${circuit.swung}`);
});

test('placeCar clears wheel lock, nitro state, and accelerations cleanly', () => {
  const car = createCar(world.loopTrack);
  const air = createAir();
  car.wheelAngle = 0.5;
  car.powerOverHold = 0.4;
  car.boosting = true;
  car.boostCooldown = 1.2;
  car.boostRechargeTime = 0.8;
  car.longAccel = 12;
  car.latAccel = -9;
  placeCar(car, air, 0, 300, Math.PI);
  assert.equal(car.wheelAngle, 0);
  assert.equal(car.powerOverHold, 0);
  assert.equal(car.boosting, false);
  assert.equal(car.boostCooldown, 0);
  assert.equal(car.boostRechargeTime, 0);
  assert.equal(car.longAccel, 0);
  assert.equal(car.latAccel, 0);
});

test('landing pitch eases smoothly and building bounce yaw rate stays clamped', () => {
  const car = createCar(world.loopTrack);
  const air = createAir();
  placeCar(car, air, 0, 300, Math.PI);
  air.airborne = true;
  air.y = 0.05;
  air.vy = -10;
  air.pitch = 0.35;
  car.vz = -20;
  stepFreeCar(car, air, FLOOR_IT, world, STEP);
  assert.equal(air.airborne, false);
  assert.ok(air.pitch > 0.25 && air.pitch < 0.35, `expected damped pitch, got ${air.pitch}`);

  const block = world.blocks.find((candidate) => candidate.kind === 'tower');
  assert.ok(block);
  const z = (block.minZ + block.maxZ) / 2;
  placeCar(car, air, block.minX - 0.5, z, Math.PI / 4);
  car.vx = 90;
  car.vz = 90;
  car.yawRate = 0;
  collideCar(car, world, 0);
  assert.ok(Math.abs(car.yawRate) <= DRIVE.maxBounceYawKick + 1e-6, `unclamped yaw kick ${car.yawRate}`);

  placeCar(car, air, block.minX - 0.5, z, Math.PI / 2);
  car.vx = 25;
  car.vz = 0;
  car.yawRate = 3.1;
  collideCar(car, world, 0);
  assert.ok(car.yawRate > 3.0, `pre-existing spin should not be cut: ${car.yawRate}`);
});
