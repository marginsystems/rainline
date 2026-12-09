import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLAT_TERRAIN, vec } from '../body.ts';
import { createCar, IDLE_INPUT } from '../car.ts';
import { createAir, placeCar, stepFreeCar } from './drive.ts';
import { MALIBU } from './malibu.ts';
import { attachFixturePart, breakFixture, createRoadsideFixtures, firstFixtureHit, fixtureBox, hitFixtureDebris, registerFixture, stepFixtureBodies, type FixtureKind } from './roadside-impacts.ts';
import { VEHICLES } from './vehicle-contact.ts';
import { buildWorld } from './world.ts';

const world = buildWorld(MALIBU);
const location = { x: 0, z: 296 };
const dt = 1 / 120;

function approach(kind: FixtureKind, speed: number, seconds = 1.1) {
  const field = createRoadsideFixtures();
  const driveWorld = { ...world, roadside: field };
  const fixture = registerFixture(field, kind, [fixtureBox(location.x, 0, location.z, 0, 0.12, 3)]);
  const part = attachFixturePart(fixture, { centre: vec(location.x, 1.5, location.z), half: vec(0.23, 1.5, 0.06), yaw: 0, mass: 18 });
  const car = createCar(world.loopTrack), air = createAir();
  placeCar(car, air, location.x, location.z + 3, Math.PI);
  car.vz = -speed;
  let impact = 0, contact = false;
  for (let t = 0; t < seconds; t += dt) {
    stepFreeCar(car, air, IDLE_INPUT, driveWorld, dt);
    impact = Math.max(impact, car.impact);
    contact ||= car.wallContact;
    if (impact > 0) break;
  }
  return { car, fixture, part, impact, contact };
}

test('a low-speed tap contacts a sign, while a hard hit knocks it down and slows the car', () => {
  const soft = approach('sign', 2.5);
  assert.ok(soft.contact);
  assert.equal(soft.fixture.broken, false);
  assert.equal(soft.part.body, null);
  assert.ok(soft.car.z > location.z);
  const hard = approach('sign', 21);
  assert.ok(hard.impact >= 1.7);
  assert.ok(hard.car.vz > -19);
  assert.ok(hard.fixture.broken);
  assert.ok(hard.part.body);
  assert.ok(hard.part.body.velocity.z < 0);
});

test('a hard impact bounces off utility poles and can shed a streetlamp head', () => {
  const utility = approach('support', 41);
  assert.ok(utility.contact);
  assert.equal(utility.fixture.broken, false);
  assert.ok(utility.car.z > location.z);
  const lamp = approach('streetlight', 35);
  assert.ok(lamp.contact);
  assert.ok(lamp.fixture.broken);
  assert.ok(lamp.car.z > location.z);
  assert.ok(lamp.part.body);
});

test('a high-speed sweep catches a thin panel and drops separate shelter pieces', () => {
  const field = createRoadsideFixtures();
  const shelter = registerFixture(field, 'shelter', [fixtureBox(0, 0.35, 0, 0, 3.8, 1.9, 0.07)]);
  const frame = attachFixturePart(shelter, { centre: vec(0, 1.1, 0), half: vec(1.9, 1.1, 0.5), yaw: 0, mass: 40 });
  const glass = attachFixturePart(shelter, { centre: vec(0, 1.4, 0), half: vec(1.7, 0.9, 0.04), yaw: 0, mass: 11 });
  const roof = attachFixturePart(shelter, { centre: vec(0, 2.6, 0), half: vec(1.9, 0.06, 0.75), yaw: 0, mass: 25 });
  const sweep = { fromX: 0, fromZ: -11, fromY: 0, toX: 0, toZ: 11, toY: 0 };
  const footprint = { ...VEHICLES.coupe, yaw: 0 };
  assert.equal(firstFixtureHit(field, { ...sweep, fromY: 3, toY: 3 }, footprint, footprint.height), null);
  const hit = firstFixtureHit(field, sweep, footprint, footprint.height);
  assert.ok(hit);
  assert.equal(hit.fixture, shelter);
  assert.ok(hit.time > 0.25 && hit.time < 0.5);
  assert.ok((breakFixture(field, hit, 21) ?? 0) > 7);
  assert.ok(frame.body && glass.body && roof.body);
  assert.equal(new Set([frame.body, glass.body, roof.body]).size, 3);
  assert.equal(firstFixtureHit(field, sweep, footprint, footprint.height), null);
  const rotation = roof.body.rotation.x;
  for (let i = 0; i < 120; i++) stepFixtureBodies(field, FLAT_TERRAIN, dt);
  assert.ok(roof.body.position.y < roof.centre.y);
  assert.notEqual(roof.body.rotation.x, rotation);
});

test('a car slows down and pushes a loose piece on a later contact', () => {
  const field = createRoadsideFixtures();
  const sign = registerFixture(field, 'sign', []);
  const fragment = attachFixturePart(sign, { centre: vec(0, 0.5, 0), half: vec(0.4, 0.5, 0.12), yaw: 0, mass: 50 });
  breakFixture(field, { fixture: sign, nx: 0, nz: -1, time: 0 }, 8);
  assert.ok(fragment.body);
  field.debris.set(fragment.body, 0);
  fragment.body.velocity.z = 0;
  const car = { x: 0, z: -VEHICLES.coupe.halfLength - 0.1, yaw: 0, vx: 0, vz: 12 };
  let impact = 0;
  hitFixtureDebris(field, car, 0, (loss) => { impact = loss; });
  assert.ok(impact > 0);
  assert.ok(car.vz < 12);
  assert.ok(fragment.body.velocity.z > 0);
});
