import assert from 'node:assert/strict';
import test from 'node:test';
import { createCar, IDLE_INPUT } from '../car.ts';
import { createAir, stepFreeCar } from './drive.ts';
import { RAIL_BEAM } from './guardrails.ts';
import { MALIBU } from './malibu.ts';
import { VEHICLES } from './vehicle-contact.ts';
import { buildWorld, firstGuardrailHit } from './world.ts';

const world = buildWorld(MALIBU);

function alongRail() {
  const run = world.guardrailRuns.find((candidate) => candidate.to - candidate.from > 20);
  assert.ok(run);
  const sample = run.road.samples[Math.round((run.from + run.to) / 2)];
  assert.ok(sample);
  const nx = sample.nx * run.side, nz = sample.nz * run.side;
  const inside = run.road.halfWidth - 3;
  const outside = run.road.halfWidth + 5;
  return {
    nx, nz, yaw: Math.atan2(nx, nz),
    fromX: sample.x + nx * inside, fromZ: sample.z + nz * inside,
    toX: sample.x + nx * outside, toZ: sample.z + nz * outside,
  };
}

test('the displayed W-beam catches a swept car from both sides with a height gate', () => {
  const { yaw, nx, nz, fromX, fromZ, toX, toZ } = alongRail();
  const body = { ...VEHICLES.coupe, yaw };
  const hit = firstGuardrailHit(world, { fromX, fromZ, toX, toZ, fromY: 0, toY: 0 }, body, body.height);
  assert.ok(hit && hit.time > 0 && hit.time < 1);
  assert.ok(hit.nx * nx + hit.nz * nz < -0.8);
  const reverse = firstGuardrailHit(world, { fromX: toX, fromZ: toZ, toX: fromX, toZ: fromZ, fromY: 0, toY: 0 }, body, body.height);
  assert.ok(reverse && reverse.nx * nx + reverse.nz * nz > 0.8);
  const above = RAIL_BEAM.low + RAIL_BEAM.height + 0.1;
  assert.equal(firstGuardrailHit(world, { fromX, fromZ, toX, toZ, fromY: above, toY: above }, body, body.height), null);
});

test('Malibu free driving reports and resolves a hit without crossing the beam', () => {
  const { yaw, nx, nz, fromX, fromZ } = alongRail();
  const car = createCar(world.loopTrack);
  const air = createAir();
  car.x = fromX;
  car.z = fromZ;
  car.yaw = yaw;
  car.vx = nx * 59;
  car.vz = nz * 59;
  let hit = false;
  for (let i = 0; i < 36 && !hit; i++) {
    stepFreeCar(car, air, IDLE_INPUT, world, 1 / 120);
    hit = car.wallContact;
  }
  assert.ok(hit && car.impact > 0);
  assert.ok(car.vx * nx + car.vz * nz < 0);
  assert.ok((car.x - fromX) * nx + (car.z - fromZ) * nz < 3);
});
