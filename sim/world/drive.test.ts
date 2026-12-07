import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, driveCar, IDLE_INPUT, STOCK_HANDLING, type CarHandling, type CarInput } from '../car.ts';
import { CITY_HANDLING, cityGrip, collideCar, createAir, DRIVE, placeCar, stepFreeCar } from './drive.ts';
import { MALIBU } from './malibu.ts';
import { STOREFRONT, type Storefront } from './storefront.ts';
import { hullReach, VEHICLES } from './vehicle-contact.ts';
import { buildWorld, pushOutOfBlocks } from './world.ts';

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

test('a short handbrake tap turns onto the cross street and catches on dry and wet pavement', () => {
  for (const wetness of [0, 1]) {
    for (const { side, keepThrottle } of [{ side: -1, keepThrottle: false }, { side: 1, keepThrottle: true }]) {
      const car = createCar(world.loopTrack), air = createAir();
      placeCar(car, air, -3.5 * side, 106, 0);
      car.vz = 60 / 3.6;
      let release = -1, caught = -1, peakSlip = 0;
      for (let frame = 0; frame < 3 / STEP; frame++) {
        if (release < 0 && car.yaw * side >= 82 * Math.PI / 180) release = frame;
        const steering = release < 0;
        const handbrake = frame < 0.25 / STEP;
        const throttle = Number(!handbrake && (steering || keepThrottle));
        stepFreeCar(car, air, { ...IDLE_INPUT, steer: steering ? side : 0, handbrake, throttle }, world, STEP, undefined, wetness);
        assert.equal(air.surface, 'road');
        assert.equal(car.wallContact, false);
        peakSlip = Math.max(peakSlip, Math.abs(car.slip));
        if (release >= 0 && caught < 0 && !car.drifting && Math.abs(car.slip) < 0.08) caught = frame;
        if (release >= 0 && frame - release >= 1 / STEP) break;
      }
      assert.ok(release >= 0 && caught >= release && (caught - release) * STEP <= 0.7, `release ${release}, caught ${caught}`);
      assert.ok(peakSlip > 0.3 && peakSlip < 0.75, `peak slip ${peakSlip}`);
      const heading = side * Math.atan2(car.vx, car.vz) * 180 / Math.PI;
      assert.ok(heading > 84 && heading < 98, `exit direction ${heading}°`);
      assert.ok(car.x * side > 13 && Math.abs(car.z - 120) < 6, `exit at ${car.x}, ${car.z}`);
      assert.ok(car.speed > 11, `exit speed ${car.speed}`);
    }
  }
});

test('countersteer catches a powered wet slide while holding the turn sustains it', () => {
  const car = createCar(world.loopTrack), air = createAir();
  placeCar(car, air, -3.5, 101, 0);
  car.vz = 60 / 3.6;
  for (let frame = 0; frame < 0.75 / STEP; frame++) {
    const handbrake = frame < 0.25 / STEP;
    stepFreeCar(car, air, { ...FLOOR_IT, throttle: Number(!handbrake), steer: 1, handbrake }, world, STEP, undefined, 1);
  }
  const sideways = Math.abs(car.slip);
  assert.ok(sideways > 0.3);
  for (const steer of [-1, 1]) {
    const exit = { ...car }, exitAir = { ...air };
    for (let frame = 0; frame < 0.25 / STEP; frame++) {
      stepFreeCar(exit, exitAir, { ...FLOOR_IT, steer }, world, STEP, undefined, 1);
      assert.equal(exitAir.surface, 'road');
      assert.equal(exit.wallContact, false);
    }
    if (steer < 0) assert.ok(Math.abs(exit.slip) < sideways * 0.6);
    else assert.ok(Math.abs(exit.slip) > sideways);
  }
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

function handbrakeTurn(handling: CarHandling): { speed: number; turned: number } {
  const car = createCar(world.loopTrack);
  car.yaw = 0;
  car.vx = 0;
  car.vz = 32;
  const input: CarInput = { ...IDLE_INPUT, steer: 1, handbrake: true };
  for (let t = 0; t < 1.2; t += STEP) driveCar(car, input, false, STEP, { handling });
  return { speed: Math.hypot(car.vx, car.vz), turned: Math.abs(Math.atan2(car.vx, car.vz)) };
}

test('a held handbrake turns both cars past a right angle, and the city car scrubs far more speed without turning less', () => {
  const circuit = handbrakeTurn(STOCK_HANDLING);
  const city = handbrakeTurn(CITY_HANDLING);
  assert.ok(circuit.turned > Math.PI / 2 && city.turned > Math.PI / 2, `${city.turned} and ${circuit.turned}`);
  assert.ok(city.turned >= circuit.turned, `${city.turned} vs ${circuit.turned}`);
  assert.ok(city.speed < circuit.speed * 0.6, `${city.speed} vs ${circuit.speed}`);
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

function storefrontRun(w: ReturnType<typeof buildWorld>, front: Storefront, speed: number, offset: number, y = 0) {
  const car = createCar(w.loopTrack), air = createAir();
  placeCar(car, air, front.x + front.nx * STOREFRONT.approach + front.nz * offset, front.z + front.nz * STOREFRONT.approach - front.nx * offset, front.yaw + Math.PI);
  air.y = y;
  air.airborne = y > 0;
  car.vx = -front.nx * speed;
  car.vz = -front.nz * speed;
  return { car, air };
}

test('both Malibu storefronts keep their glass at parking speed and open for an aligned impact', () => {
  const w = buildWorld(MALIBU);
  assert.equal(w.storefronts.size, 2);
  for (const front of w.storefronts.values()) {
    const slow = storefrontRun(w, front, 2, 0);
    slow.car.x = front.x + front.nx * (VEHICLES.coupe.halfLength + 0.01);
    slow.car.z = front.z + front.nz * (VEHICLES.coupe.halfLength + 0.01);
    for (let i = 0; i < 15; i++) stepFreeCar(slow.car, slow.air, IDLE_INPUT, w, STEP);
    assert.equal(front.impact, null);
    assert.ok(slow.car.wallContact || (slow.car.x - front.x) * front.nx + (slow.car.z - front.z) * front.nz >= VEHICLES.coupe.halfLength - 1e-6);

    const fast = storefrontRun(w, front, 23, 0);
    let inside = 0, events = 0;
    for (let i = 0; i < 220; i++) {
      if (stepFreeCar(fast.car, fast.air, FLOOR_IT, w, STEP)) events++;
      inside = Math.max(inside, (front.x - fast.car.x) * front.nx + (front.z - fast.car.z) * front.nz);
    }
    assert.equal(events, 1, front.label);
    assert.ok(front.impact);
    assert.ok(inside > 3 && inside <= STOREFRONT.depth - VEHICLES.coupe.halfLength + 1e-6, `${front.label} depth ${inside}`);
    const { x, z, nx, nz } = front;
    assert.equal(pushOutOfBlocks(w, x - nx, z - nz, 0.28), null);
    assert.ok(pushOutOfBlocks(w, x - nx, z - nz, 0.28, STOREFRONT.height + 0.1));
    assert.ok(pushOutOfBlocks(w, x - nx * 2 + nz * front.width / 2, z - nz * 2 - nx * front.width / 2, 0.28));
  }
});

test('a fast hit on a storefront jamb leaves the glass intact', () => {
  const w = buildWorld(MALIBU);
  const front = [...w.storefronts.values()][0];
  assert.ok(front);
  const { car, air } = storefrontRun(w, front, 23, front.width / 2);
  for (let i = 0; i < 180; i++) stepFreeCar(car, air, FLOOR_IT, w, STEP);
  assert.equal(front.impact, null);
  assert.ok(car.damage > 0);
});

test('an angled bumper corner clears a wall and a fast coupe cannot pass through a lamppost', () => {
  const wall = world.blocks.find((block) => block.kind === 'tower' && !world.storefronts.has(block));
  assert.ok(wall);
  const car = createCar(world.loopTrack), air = createAir();
  placeCar(car, air, wall.minX - 1.9, (wall.minZ + wall.maxZ) / 2, Math.PI / 4);
  const reach = hullReach({ ...VEHICLES.coupe, yaw: car.yaw }, 1, 0);
  assert.ok(reach > 1.9);
  collideCar(car, world, 0);
  assert.ok(car.x + reach <= wall.minX + 1e-6);
  assert.equal(car.wallNx, 1);
  assert.equal(Math.abs(car.wallNz), 0);

  const row = world.lampRows.find(({ road }) => road.id === 'avenue-200');
  const post = row?.lamps[2];
  assert.ok(post);
  const fx = Math.sin(post.yaw), fz = Math.cos(post.yaw);
  placeCar(car, air, post.x - fx * 6, post.z - fz * 6, post.yaw);
  assert.equal(car.wallNx, 0);
  assert.equal(car.wallNz, 0);
  car.vx = fx * 36; car.vz = fz * 36;
  for (let i = 0; i < 36; i++) stepFreeCar(car, air, IDLE_INPUT, world, STEP);
  assert.ok(car.damage > 0);
  assert.ok((post.x - car.x) * fx + (post.z - car.z) * fz >= VEHICLES.coupe.halfLength, `${car.x}, ${car.z}`);
});

test('surface grip, rain and rolling resistance affect the coupe', () => {
  const dry = cityGrip('road', 0), wet = cityGrip('road', 1), sand = cityGrip('sand', 0);
  assert.ok(dry.tyreAcceleration > wet.tyreAcceleration && wet.tyreAcceleration > sand.tyreAcceleration);
  assert.ok(sand.rollingAcceleration > dry.rollingAcceleration);
  assert.ok(dry.dragFactor > 0);
  const brake = (vehicleGrip: ReturnType<typeof cityGrip>) => {
    const car = createCar(world.loopTrack);
    placeCar(car, createAir(), 0, 300, 0);
    car.vz = 20;
    for (let i = 0; i < 120; i++) driveCar(car, { ...IDLE_INPUT, brake: 1 }, false, STEP, { vehicleGrip });
    return car.z - 300;
  };
  assert.ok(brake(wet) > brake(dry) + 0.5);
});

test('the city car tucks its nose in under a trail brake and stays straight under a straight-line stop', () => {
  const corner = (input: CarInput): number => {
    const car = createCar(world.loopTrack), air = createAir();
    placeCar(car, air, 0, 300, Math.PI);
    car.vz = -35;
    let slip = 0;
    for (let i = 0; i < Math.round(1 / STEP); i++) {
      stepFreeCar(car, air, input, world, STEP);
      assert.equal(car.impact, 0);
      slip = Math.max(slip, Math.abs(car.slip));
    }
    assert.equal(air.surface, 'road');
    return slip;
  };
  const coasting = corner({ ...IDLE_INPUT, steer: 1 });
  const braking = corner({ ...IDLE_INPUT, steer: 1, brake: 0.4 });
  assert.ok(braking > 0.11 && braking > coasting * 2.5, `braking ${braking} vs coasting ${coasting}`);
  assert.ok(corner({ ...IDLE_INPUT, brake: 1 }) < 0.01);
});
