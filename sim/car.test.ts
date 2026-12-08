import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR, carWallReach, createCar, driveCar, finishCarStep, gearFor, IDLE_INPUT, repairCar, resetToTrack, stepCar, strikeCar, type CarInput, type CarState, type StepCarOptions } from './car.ts';
import { CITY_HANDLING, cityGrip } from './world/drive.ts';
import { buildTrack, COAST_HIGHWAY, DUSK_CIRCUIT, sampleAt } from './track.ts';

const track = buildTrack(DUSK_CIRCUIT);
const DT = 1 / 120;

function drive(car: CarState, input: CarInput, seconds: number, each?: (car: CarState) => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    stepCar(car, input, track, DT);
    each?.(car);
  }
}

function driveOpen(car: CarState, input: CarInput, seconds: number, each?: (car: CarState) => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    finishCarStep(car, input, false, driveCar(car, input, false, DT), DT);
    each?.(car);
  }
}

const finite = (car: CarState): boolean => [car.x, car.z, car.yaw, car.vx, car.vz, car.yawRate, car.wheelAngle, car.rpm, car.boost].every(Number.isFinite);

test('full throttle on the start straight builds speed without sliding', () => {
  const car = createCar(track);
  drive(car, { ...IDLE_INPUT, throttle: 1 }, 3.5);
  assert.ok(car.speed > 25 && car.speed < CAR.topSpeed, `speed ${car.speed}`);
  assert.equal(car.drifting, false);
  assert.ok(Math.abs(car.lateral) < track.halfWidth, `lateral ${car.lateral}`);
  assert.ok(car.distance > 0);
});

test('braking stops the car and then reverses it', () => {
  const car = createCar(track);
  drive(car, { ...IDLE_INPUT, throttle: 1 }, 2);
  drive(car, { ...IDLE_INPUT, brake: 1 }, 1.2);
  assert.ok(car.forwardSpeed < 1, `still moving at ${car.forwardSpeed}`);
  drive(car, { ...IDLE_INPUT, brake: 1 }, 2);
  assert.ok(car.forwardSpeed < -3 && car.forwardSpeed >= -CAR.reverseTopSpeed - 0.1);
});

test('a handbrake turn breaks traction into a held slide and earns boost', () => {
  const car = createCar(track);
  driveOpen(car, { ...IDLE_INPUT, throttle: 1 }, 2.5);
  const boostBefore = car.boost;
  driveOpen(car, { ...IDLE_INPUT, throttle: 1, steer: -1, handbrake: true }, 0.5);
  assert.equal(car.drifting, true);
  let deepest = 0;
  driveOpen(car, { ...IDLE_INPUT, throttle: 1, steer: -1 }, 0.7, (c) => {
    deepest = Math.max(deepest, Math.abs(c.slip));
    assert.equal(c.impact, 0);
  });
  assert.ok(deepest > 0.4 && deepest < 1.25, `slip angle ${deepest}`);
  assert.ok(car.boost > boostBefore);
  assert.ok(car.speed > 12, `the slide scrubbed speed to ${car.speed}`);
  assert.ok(finite(car));
});

test('steering straight after a slide brings the grip back', () => {
  const car = createCar(track);
  driveOpen(car, { ...IDLE_INPUT, throttle: 1 }, 2);
  driveOpen(car, { ...IDLE_INPUT, throttle: 1, steer: -1, handbrake: true }, 0.35);
  driveOpen(car, { ...IDLE_INPUT, throttle: 0.6 }, 0.75, (c) => assert.equal(c.impact, 0));
  assert.equal(car.drifting, false);
  assert.ok(Math.abs(car.slip) < 0.05);
  assert.ok(car.grip > CAR.gripFull * 0.9);
});

test('ordinary steering at speed corners on grip', () => {
  const car = createCar(track);
  drive(car, { ...IDLE_INPUT, throttle: 1 }, 3);
  let deepest = 0;
  drive(car, { ...IDLE_INPUT, throttle: 1, steer: 0.5 }, 0.5, (c) => { deepest = Math.max(deepest, Math.abs(c.slip)); });
  assert.ok(deepest < CAR.driftEnterSlip, `slip ${deepest}`);
});

test('holding full lock under power at speed kicks the tail out, and it holds a slow, deep slide', () => {
  const car = createCar(track);
  drive(car, { ...IDLE_INPUT, throttle: 1 }, 1.4);
  assert.equal(car.drifting, false);
  drive(car, { ...IDLE_INPUT, throttle: 1, steer: 1 }, 0.9);
  assert.equal(car.drifting, true);
  assert.ok(Math.abs(car.slip) > 0.35, `slip ${car.slip}`);
  assert.ok(car.speed > 12 && car.speed < 30, `speed ${car.speed}`);
});

function pathTurnMetres(plan: (t: number) => CarInput, seconds: number): { metres: number; heading: number } {
  const car = createCar(track);
  car.yaw = 0;
  car.vx = 0;
  car.vz = 30;
  let metres = Infinity, travelled = 0;
  for (let t = 0; t < seconds; t += DT) {
    driveCar(car, plan(t), false, DT);
    travelled += Math.hypot(car.vx, car.vz) * DT;
    if (metres === Infinity && Math.abs(Math.atan2(car.vx, car.vz)) >= Math.PI / 2) metres = travelled;
  }
  return { metres, heading: Math.atan2(car.vx, car.vz) };
}

test('the handbrake pivots a drift through a right angle much tighter than steering alone', () => {
  const steering = pathTurnMetres(() => ({ ...IDLE_INPUT, throttle: 0.6, steer: 1 }), 3);
  const held = pathTurnMetres(() => ({ ...IDLE_INPUT, steer: 1, handbrake: true }), 3);
  const tapped = pathTurnMetres((t) => ({ ...IDLE_INPUT, throttle: 0.6, steer: 1, handbrake: t % 0.5 < 0.18 && t < 1.6 }), 3);
  assert.ok(held.metres < steering.metres * 0.65, `held ${held.metres} vs steering ${steering.metres}`);
  assert.ok(tapped.metres < steering.metres * 0.8, `tapped ${tapped.metres} vs steering ${steering.metres}`);
});

test('steering out of a drift opens the line instead of carving round', () => {
  const into = pathTurnMetres((t) => ({ ...IDLE_INPUT, throttle: t < 0.3 ? 0 : 0.8, steer: 1, handbrake: t < 0.3 }), 2);
  const out = pathTurnMetres((t) => ({ ...IDLE_INPUT, throttle: t < 0.3 ? 0 : 0.8, steer: t < 0.5 ? 1 : -0.4, handbrake: t < 0.3 }), 2);
  assert.ok(into.metres < 50, `into ${into.metres}`);
  assert.equal(out.metres, Infinity);
  assert.ok(Math.abs(out.heading) < Math.abs(into.heading) * 0.5, `${out.heading} vs ${into.heading}`);
});

function cornerAt35(input: CarInput, handling: StepCarOptions = {}): { slip: number; drifted: boolean } {
  const car = createCar(track);
  car.yaw = 0;
  car.vx = 0;
  car.vz = 35;
  let slip = 0, drifted = false;
  for (let i = 0; i < Math.round(1 / DT); i++) {
    finishCarStep(car, input, false, driveCar(car, input, false, DT, handling), DT);
    slip = Math.max(slip, Math.abs(car.slip));
    drifted ||= car.drifting;
  }
  return { slip, drifted };
}

test('braking into a corner shifts weight forward so the tail steps out, and a firm trail brake at full lock starts a drift', () => {
  const coastHalf = cornerAt35({ ...IDLE_INPUT, steer: 0.5 });
  const trailHalf = cornerAt35({ ...IDLE_INPUT, steer: 0.5, brake: 0.3 });
  assert.ok(trailHalf.slip > coastHalf.slip * 1.5, `trail ${trailHalf.slip} vs coast ${coastHalf.slip}`);
  assert.equal(trailHalf.drifted, false);
  assert.equal(cornerAt35({ ...IDLE_INPUT, steer: 1 }).drifted, false);
  assert.equal(cornerAt35({ ...IDLE_INPUT, steer: 1, brake: 0.4 }).drifted, true);
  assert.ok(cornerAt35({ ...IDLE_INPUT, brake: 1 }).slip < 0.01);
});

function heldDriftSlip(steer: number, handling: StepCarOptions = {}): { slip: number; drifting: boolean } {
  const car = createCar(track);
  car.yaw = 0;
  car.vx = 0;
  car.vz = 30;
  const step = (input: CarInput): void => finishCarStep(car, input, false, driveCar(car, input, false, DT, handling), DT);
  for (let i = 0; i < Math.round(0.3 / DT); i++) step({ ...IDLE_INPUT, steer: 1, throttle: 1, handbrake: true });
  for (let i = 0; i < Math.round(2.5 / DT); i++) step({ ...IDLE_INPUT, steer, throttle: 1 });
  return { slip: Math.abs(car.slip), drifting: car.drifting };
}

test('under power the drift settles at an angle that grows evenly with steering into the slide, on stock and city handling', () => {
  for (const handling of [{}, { handling: CITY_HANDLING, vehicleGrip: cityGrip('road', 0) }]) {
    const ladder = [0.45, 0.6, 0.75, 0.9, 1].map((steer) => heldDriftSlip(steer, handling));
    for (const held of ladder) assert.equal(held.drifting, true);
    assert.ok((ladder[0]?.slip ?? 0) > 0.2, `half lock ${ladder[0]?.slip}`);
    for (let i = 1; i < ladder.length; i++) {
      const step = (ladder[i]?.slip ?? 0) - (ladder[i - 1]?.slip ?? 0);
      assert.ok(step > 0.02 && step < 0.15, `steps ${ladder.map((held) => held.slip.toFixed(2)).join(' ')}`);
    }
    assert.equal(heldDriftSlip(0, handling).drifting, false);
  }
});

test('lifting in a slide sheds sideways speed while carrying speed out of the corner', () => {
  const car = createCar(track);
  const entry = sampleAt(track, car.trackIndex);
  car.x += 3 * entry.nx;
  car.z += 3 * entry.nz;
  driveOpen(car, { ...IDLE_INPUT, throttle: 1 }, 1.4);
  driveOpen(car, { ...IDLE_INPUT, throttle: 1, steer: -1 }, 0.7);
  assert.ok(Math.abs(car.slip) > 0.35);
  const before = car.speed;
  driveOpen(car, { ...IDLE_INPUT, steer: -0.3 }, 0.5, (c) => assert.equal(c.impact, 0));
  assert.ok(car.speed > before * 0.72, `speed fell from ${before} to ${car.speed}`);
  assert.ok(Math.abs(car.slip) < 0.09, `exit slip ${car.slip}`);
});

test('throttle and full lock from low speed spins the car into a donut', () => {
  const car = createCar(track);
  drive(car, { ...IDLE_INPUT, throttle: 1 }, 0.6);
  const startYaw = car.yaw;
  let turned = 0, last = startYaw;
  drive(car, { ...IDLE_INPUT, throttle: 1, steer: 1 }, 4, (c) => {
    let step = c.yaw - last;
    if (step > Math.PI) step -= Math.PI * 2;
    if (step < -Math.PI) step += Math.PI * 2;
    turned += step;
    last = c.yaw;
  });
  assert.ok(turned > Math.PI, `turned ${turned}`);
});

test('the walls contain the car', () => {
  const car = createCar(track);
  let hardest = 0;
  drive(car, { ...IDLE_INPUT, throttle: 1, steer: 0.35 }, 8, (c) => {
    hardest = Math.max(hardest, c.impact);
    const sample = sampleAt(track, c.trackIndex);
    if (c.wallContact) assert.ok(Math.sign(c.lateral) * (c.wallNx * sample.nx + c.wallNz * sample.nz) > 0.99);
    else assert.equal(Math.hypot(c.wallNx, c.wallNz), 0);
    assert.ok(Math.abs(c.lateral) <= track.wallOffset - carWallReach(c.yaw, sample.nx, sample.nz, sample.curvature) + 1e-6);
  });
  assert.ok(hardest > 2, 'the car never reached a wall');
  assert.ok(finite(car));
});

test('hard wall hits add damage that slows the car until it is repaired', () => {
  const car = createCar(track);
  drive(car, { ...IDLE_INPUT, throttle: 1, steer: 0.35 }, 8);
  assert.ok(car.damage > 0.05 && car.damage <= 1, `damage ${car.damage}`);
  assert.ok(Math.abs(Math.hypot(car.impactNx, car.impactNz) - 1) < 1e-6);
  const wrecked = createCar(track);
  wrecked.damage = 1;
  drive(wrecked, { ...IDLE_INPUT, throttle: 1 }, 3);
  const fresh = createCar(track);
  drive(fresh, { ...IDLE_INPUT, throttle: 1 }, 3);
  assert.ok(wrecked.speed < fresh.speed - 2);
  repairCar(wrecked);
  assert.equal(wrecked.damage, 0);
});

test('a hit from traffic damages the car like a wall does, and only the hardest hit of a step counts', () => {
  const car = createCar(track);
  strikeCar(car, 30, 0, 1);
  const after = car.damage;
  assert.ok(after > 0 && car.impact === 30 && car.impactNz === 1);
  strikeCar(car, 10, 1, 0);
  assert.equal(car.damage, after);
  assert.equal(car.impactNz, 1);
  const brushed = createCar(track);
  strikeCar(brushed, CAR.damageFreeImpact, 1, 0);
  assert.equal(brushed.damage, 0);
});

test('a light brush with the wall does no damage', () => {
  const car = createCar(track);
  const sample = sampleAt(track, car.trackIndex);
  const reach = track.wallOffset - CAR.halfWidth - 0.1;
  car.x = sample.x + sample.nx * reach;
  car.z = sample.z + sample.nz * reach;
  car.lateral = reach;
  car.vx = sample.nx * (CAR.damageFreeImpact - 1);
  car.vz = sample.nz * (CAR.damageFreeImpact - 1);
  let hardest = 0;
  drive(car, IDLE_INPUT, 0.5, (c) => { hardest = Math.max(hardest, c.impact); });
  assert.ok(hardest > 1 && hardest < CAR.damageFreeImpact, `impact ${hardest}`);
  assert.equal(car.damage, 0);
});

test('boost drains while held and lifts the top speed', () => {
  const car = createCar(track);
  car.boost = 1;
  drive(car, { ...IDLE_INPUT, throttle: 1, boost: true }, 2);
  assert.ok(car.boost < 0.5);
  const boosted = car.speed;
  const plain = createCar(track);
  drive(plain, { ...IDLE_INPUT, throttle: 1 }, 2);
  assert.ok(boosted > plain.speed + 4);
});

test('resetting puts the car back on the centre line at rest', () => {
  const car = createCar(track);
  drive(car, { ...IDLE_INPUT, throttle: 1, steer: 0.35 }, 6);
  resetToTrack(car, track);
  assert.equal(car.speed, 0);
  assert.equal(car.lateral, 0);
});

test('gears shift up with speed and hold through small dips', () => {
  assert.equal(gearFor(0, 0), 0);
  assert.equal(gearFor(30, 0), 2);
  assert.equal(gearFor(24, 2), 2);
  assert.equal(gearFor(18, 2), 1);
});

test('low-speed grip turning obeys the Ackermann turning radius and turns the front wheels cleanly into the turn', () => {
  const car = createCar(track);
  const minRadius = CAR.wheelbase / Math.tan(CAR.maxSteerAngle);
  car.vx = Math.sin(car.yaw) * 6;
  car.vz = Math.cos(car.yaw) * 6;
  drive(car, { ...IDLE_INPUT, throttle: 0.35, steer: 1 }, 0.5, (c) => {
    if (c.speed > 2 && Math.abs(c.yawRate) > 1e-3 && !c.drifting) {
      const radius = c.speed / Math.abs(c.yawRate);
      assert.ok(radius >= minRadius - 0.05, `turning radius ${radius} tighter than Ackermann limit ${minRadius}`);
    }
  });
  assert.equal(car.drifting, false);
  assert.ok(car.wheelAngle > 0.45 && car.wheelAngle <= CAR.maxSteerAngle + 1e-6, `low-speed wheelAngle ${car.wheelAngle}`);
});

test('medium and high-speed steering turns crisply with clearly visible front wheel lock', () => {
  const medium = createCar(track);
  medium.vx = Math.sin(medium.yaw) * 22;
  medium.vz = Math.cos(medium.yaw) * 22;
  const startYaw = medium.yaw;
  drive(medium, { ...IDLE_INPUT, throttle: 0.5, steer: 1 }, 0.4);
  assert.equal(medium.drifting, false);
  assert.ok(medium.yaw - startYaw > 0.32, `medium-speed turn too sluggish: ${medium.yaw - startYaw}`);
  assert.ok(medium.wheelAngle > 0.35, `medium-speed wheelAngle too small: ${medium.wheelAngle}`);

  const fast = createCar(track);
  fast.vx = Math.sin(fast.yaw) * 45;
  fast.vz = Math.cos(fast.yaw) * 45;
  drive(fast, { ...IDLE_INPUT, throttle: 0.4, steer: 1 }, 0.5);
  assert.equal(fast.drifting, false);
  assert.ok(fast.wheelAngle > 0.22 && fast.wheelAngle < CAR.maxSteerAngle, `high-speed wheelAngle ${fast.wheelAngle}`);
});

test('angled and sideways wall crashes keep all four car corners inside the barrier', () => {
  for (const offsetAngle of [Math.PI / 4, Math.PI / 2, -Math.PI / 3]) {
    const car = createCar(track);
    const sample = sampleAt(track, car.trackIndex);
    car.yaw += offsetAngle;
    const toward = track.wallOffset - 0.5;
    car.x = sample.x + sample.nx * toward;
    car.z = sample.z + sample.nz * toward;
    car.lateral = toward;
    car.vx = sample.nx * 18 + sample.tx * 12;
    car.vz = sample.nz * 18 + sample.tz * 12;
    car.yawRate = 2.4;
    drive(car, { ...IDLE_INPUT, throttle: 1, steer: 1 }, 1.2, (c) => {
      const s = sampleAt(track, c.trackIndex);
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      const lx = fz, lz = -fx;
      for (const fl of [-CAR.halfLength, CAR.halfLength]) {
        for (const fw of [-CAR.halfWidth, CAR.halfWidth]) {
          const cornerLat = c.lateral + (fx * fl + lx * fw) * s.nx + (fz * fl + lz * fw) * s.nz;
          assert.ok(Math.abs(cornerLat) <= track.wallOffset + 1e-4, `corner lateral ${cornerLat} exceeded wall ${track.wallOffset}`);
        }
      }
    });
    assert.ok(finite(car));
  }
});

test('nitrous enforces exhaust cooldown without stutter when shift is held or spammed, then refills dynamically', () => {
  const highway = buildTrack(COAST_HIGHWAY);
  const driveOn = (car: CarState, input: CarInput, seconds: number, each?: (c: CarState) => void): void => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      stepCar(car, input, highway, DT);
      each?.(car);
    }
  };
  const car = createCar(highway);
  car.boost = 0.28;
  car.vx = Math.sin(car.yaw) * 35;
  car.vz = Math.cos(car.yaw) * 35;
  driveOn(car, { ...IDLE_INPUT, throttle: 1, boost: true }, 1.1);
  assert.equal(car.boosting, false);
  assert.ok(car.boostCooldown > 0.5, `expected empty cooldown, got ${car.boostCooldown}`);

  let retriggeredDuringCooldown = false;
  driveOn(car, { ...IDLE_INPUT, throttle: 1, boost: true }, 1.2, (c) => {
    if (c.boostCooldown > 0 && c.boosting) retriggeredDuringCooldown = true;
  });
  assert.equal(retriggeredDuringCooldown, false);

  driveOn(car, { ...IDLE_INPUT, throttle: 1, boost: false }, 2.2);
  assert.equal(car.boostCooldown, 0);
  assert.ok(car.boost > 0.65, `expected dynamic rapid refill, got ${car.boost}`);

  const spammed = createCar(highway);
  spammed.boost = 0.9;
  driveOn(spammed, { ...IDLE_INPUT, throttle: 1, boost: true }, 0.25);
  assert.equal(spammed.boosting, true);
  driveOn(spammed, { ...IDLE_INPUT, throttle: 1, boost: false }, 0.05);
  assert.equal(spammed.boosting, false);
  assert.ok(spammed.boostCooldown > 0.5, `expected release cooldown, got ${spammed.boostCooldown}`);
  driveOn(spammed, { ...IDLE_INPUT, throttle: 1, boost: true }, 0.3);
  assert.equal(spammed.boosting, false);
});

test('grounded off-road drifts charge nitro boost while ungrounded or water slides do not', () => {
  const car = createCar(track);
  car.drifting = true;
  car.boost = 0.2;
  car.boostCooldown = 0.5;
  car.vx = 18;
  car.vz = 18;
  car.yaw = 0;
  const drive = { boosting: false, steerCurve: 0, traction: 0.4, draft: 0 };

  finishCarStep(car, IDLE_INPUT, true, drive, DT, true);
  assert.equal(car.onRoad, false);
  assert.ok(car.boost > 0.2, `expected grounded off-road drift to earn boost, got ${car.boost}`);

  const inWater = createCar(track);
  inWater.drifting = true;
  inWater.boost = 0.2;
  inWater.boostCooldown = 0.5;
  inWater.vx = 18;
  inWater.vz = 18;
  inWater.yaw = 0;
  finishCarStep(inWater, IDLE_INPUT, true, drive, DT, false);
  assert.equal(inWater.boost, 0.2);
});

test('full throttle launch from rest raises rpm monotonically through first gear without dipping', () => {
  const car = createCar(track);
  let previousRpm = car.rpm;
  let stepsInFirst = 0;
  for (let i = 0; i < Math.round(1.5 / DT); i++) {
    stepCar(car, { ...IDLE_INPUT, throttle: 1 }, track, DT);
    if (car.gear > 0) break;
    assert.ok(car.rpm >= previousRpm - 1e-9, `rpm dipped from ${previousRpm} to ${car.rpm} at speed ${car.speed}`);
    previousRpm = car.rpm;
    stepsInFirst++;
  }
  assert.ok(stepsInFirst > 60, `expected at least 0.5s in first gear, got ${stepsInFirst}`);
  assert.ok(previousRpm > 0.75, `expected rpm to climb cleanly, got ${previousRpm}`);
});
