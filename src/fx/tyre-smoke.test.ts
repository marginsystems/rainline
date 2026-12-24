import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { carHull } from '../../sim/world/car-hull.ts';
import { HOLDS_SHAPE } from '../render/pixel-motion.ts';
import { createPuffSheets } from './puff-sheets.ts';
import { createTyreSmoke, puffAlpha, puffSize, rearSmoke, TYRE_SMOKE, type TyrePuff, type TyreSmoke } from './tyre-smoke.ts';

const STEP = 1 / 60, SPEED = 54, still = new THREE.Matrix4(), rolling = { car: still, vx: 0, vz: SPEED, daylight: 0, braking: 0 };
const arrived = { loaded: Promise.resolve(), sent: Promise.resolve() };
const smokeOf = (): TyreSmoke => createTyreSmoke(createPuffSheets(() => arrived));
const puffAt = (z: number): TyrePuff => ({ x: 0.9, y: 0.13, z, vx: 0, vz: SPEED, ground: 0, thick: 1, late: 0, car: 0 });
const uniform = ({ object }: TyreSmoke, name: string): unknown => object.material.uniforms[name]?.value;

test('a puff grows all its life and comes and goes over several frames', () => {
  for (const life of TYRE_SMOKE.life) for (const alpha of TYRE_SMOKE.alpha) {
    let size = puffSize(TYRE_SMOKE.start[0], TYRE_SMOKE.end[1], 0), shown = 0;
    for (let age = STEP; age < life + STEP; age += STEP) {
      const grown = puffSize(TYRE_SMOKE.start[0], TYRE_SMOKE.end[1], age), next = puffAlpha(alpha, Math.min(age, life), life);
      assert.ok(grown > size && grown - size < 0.2 && Math.abs(next - shown) < 0.4);
      size = grown;
      shown = next;
    }
    assert.ok(size > TYRE_SMOKE.end[0] && shown < 1e-6);
  }
});

test('smoke stays above the road, falls behind the car that made it and is gone after its life', () => {
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace');
  smoke.puff(puffAt(0));
  for (let time = STEP; time < TYRE_SMOKE.life[0]; time += STEP) {
    smoke.update(STEP, rolling);
    assert.ok(places.getY(0) >= places.getW(0) * TYRE_SMOKE.sit - 1e-6);
    if (time > 0.5) assert.ok(SPEED * time - places.getZ(0) > 5);
  }
  for (let time = 0; time < TYRE_SMOKE.life[1]; time += STEP) smoke.update(STEP, rolling);
  assert.deepEqual([smoke.count, smoke.object.geometry.instanceCount], [0, 0]);
});

test('a new puff starts at the tyre at any frame rate, never ahead of it', () => {
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace');
  for (const frame of [1 / 120, 1 / 60, 1 / 20, 1 / 10]) for (const share of [0, 0.3, 0.7, 1]) {
    const late = frame * share;
    smoke.clear();
    smoke.puff({ ...puffAt(-SPEED * late), late });
    smoke.update(frame, rolling);
    const behind = -places.getZ(0), aside = TYRE_SMOKE.aside * late + 1e-6;
    assert.ok(behind >= SPEED * (1 - TYRE_SMOKE.carry[1]) * late - aside && behind <= SPEED * (1 - TYRE_SMOKE.carry[0]) * late + aside, `${frame} ${share}: ${behind}`);
    smoke.update(frame, rolling);
    assert.ok(places.getZ(0) + behind > SPEED * frame * 0.6);
  }
});

test('the newest smoke is drawn first, so the older smoke nearer to the camera lies over it', () => {
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace');
  for (let i = 0; i < 12; i++) {
    smoke.puff(puffAt(i * 40));
    smoke.update(STEP, rolling);
  }
  assert.equal(smoke.object.geometry.instanceCount, 12);
  for (let i = 1; i < 12; i++) assert.ok(places.getZ(i) < places.getZ(i - 1));
});

test('a weak slide makes thinner smoke, never single balls: at any demand and speed the new puffs of a tyre overlap', () => {
  const { fast } = TYRE_SMOKE.push;
  assert.deepEqual([rearSmoke(0, fast), rearSmoke(1, fast)], [{ rate: 0, thick: 0 }, { rate: TYRE_SMOKE.rate, thick: 1 }]);
  for (let speed = 0; speed <= 80; speed += 5) {
    let before = 0;
    for (let demand = 0.06; demand <= 1; demand += 0.01) {
      const { rate, thick } = rearSmoke(demand, speed), apart = speed * (1 - TYRE_SMOKE.carry[0]) / (rate / 2);
      assert.ok(apart < TYRE_SMOKE.start[0] * 1.1, `${demand} at ${speed}: ${apart}`);
      assert.ok(thick >= before && thick - before < 0.12, `${demand}: ${before} to ${thick}`);
      before = thick;
    }
  }
});

test('a burnout on the spot stays cheap: few small puffs, because none of them falls behind', () => {
  const { life, end, spread } = TYRE_SMOKE, metres = (speed: number, size: number, lasts: number): number => rearSmoke(1, speed).rate * life[1] * lasts * (end[1] * size) ** 2;
  assert.ok(metres(0, spread.size, spread.life) < metres(TYRE_SMOKE.push.fast, 1, 1) * 0.04);
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace'), grown = (speed: number): number => {
    smoke.clear();
    smoke.puff({ ...puffAt(0), vz: speed });
    for (let time = 0; time < life[0] * spread.life - STEP * 2; time += STEP) smoke.update(STEP, { ...rolling, vz: speed });
    return places.getW(0);
  };
  assert.ok(grown(0) < end[1] * spread.size && grown(SPEED) > end[0] * 0.8);
});

test('smoke is born small at the foot of the tyre, spares the wheels and the tail lamps and may cross the lower rear corner', () => {
  const { spare: { boxes }, tail, start, contact } = TYRE_SMOKE, { halfWidth, front, rear, tall } = carHull('player');
  const spared = (x: number, y: number, z: number): boolean => boxes.some(({ low, high }) => [x / halfWidth, y / tall, (z * 2 - front - rear) / (front - rear)].every((at, i) => at > (low[i] ?? 0) && at < (high[i] ?? 0)));
  assert.ok(start[1] < 0.72 && contact[0] < start[0] && Math.abs(contact[1]) < 0.2);
  for (const side of [-1, 1]) {
    assert.ok(spared(side * 1.05, 0.36, -1.33) && spared(side * 0.8, tail.at[1], rear + 0.05) && spared(side * 0.5, 1.1, -0.3));
    assert.ok(!spared(side * 0.9, 0.3, -1.9) && !spared(side * 0.93, 0.02, -1.5) && !spared(side * 0.9, 1.05, -0.3) && !spared(side * 0.5, 0.7, rear - 0.05));
  }
  assert.equal(smokeOf().object.material.fragmentShader.split('insideBox(from, ray, near, ').length - 1, boxes.length);
});

test('smoke of a rival knows the drawn body of that rival, so it can spare it like that of the player', () => {
  const smoke = smokeOf(), hull = carHull('player'), root = new THREE.Matrix4().makeRotationY(0.7).setPosition(40, 3, -20), froms = smoke.object.geometry.getAttribute('aFrom');
  smoke.follow(2, root, hull);
  smoke.puff({ ...puffAt(0), ground: 3, car: 2 });
  smoke.update(STEP, rolling);
  assert.deepEqual([froms.getX(0), froms.getY(0)], [3, 2]);
  const cars = uniform(smoke, 'uCars');
  assert.ok(Array.isArray(cars) && cars.length === TYRE_SMOKE.spare.cars && cars[2] instanceof THREE.Matrix4);
  const corner = new THREE.Vector3(hull.halfWidth, hull.tall, hull.front).applyMatrix4(root).applyMatrix4(cars[2]);
  assert.ok(corner.distanceTo(new THREE.Vector3(1, 1, 1)) < 1e-6);
  smoke.follow(TYRE_SMOKE.spare.cars, root, hull);
});

test('the longest slide never runs out of puffs', () => {
  assert.ok(TYRE_SMOKE.rate * TYRE_SMOKE.life[1] < TYRE_SMOKE.capacity);
  const smoke = smokeOf();
  for (let i = 0; i < TYRE_SMOKE.capacity + 5; i++) smoke.puff(puffAt(i));
  assert.equal(smoke.count, TYRE_SMOKE.capacity);
  smoke.clear();
  assert.deepEqual([smoke.count, smoke.object.geometry.instanceCount], [0, 0]);
});

test('the plain vapour stays until the smoke pictures have arrived', async () => {
  const smoke = smokeOf();
  for (let i = 1; i < TYRE_SMOKE.waitFrames; i++) smoke.update(STEP, rolling);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(smoke.ready, false);
  smoke.update(STEP, rolling);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(smoke.ready, true);
});

test('the shutter keeps the shape of the smoke instead of smearing it with the road behind it', () => {
  const { material } = smokeOf().object;
  for (const [name, value] of Object.entries(HOLDS_SHAPE)) assert.equal(Reflect.get(material, name), value, name);
  assert.equal(material.depthWrite, false);
});

test('the tail lamps light the smoke from the back of the car, brighter at night and under braking', () => {
  const smoke = smokeOf(), car = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(10, 2, -30), glow = (daylight: number, braking: number): number => {
    smoke.update(STEP, { ...rolling, car, daylight, braking });
    return Number(uniform(smoke, 'uGlow'));
  };
  smoke.puff(puffAt(0));
  assert.ok(glow(0, 1) > glow(0, 0) && glow(0, 0) > glow(1, 0) && glow(1, 0) > 0);
  const lamp = uniform(smoke, 'uTail');
  assert.ok(lamp instanceof THREE.Vector3 && lamp.distanceTo(new THREE.Vector3(10 + TYRE_SMOKE.tail.at[2], 2 + TYRE_SMOKE.tail.at[1], -30)) < 1e-9);
});

test('smoke is drawn out along the way only while the car moves', () => {
  const smoke = smokeOf(), length = (speed: number): number => {
    smoke.puff(puffAt(0));
    smoke.update(STEP, { ...rolling, vz: speed });
    const stream = uniform(smoke, 'uStream');
    return stream instanceof THREE.Vector3 ? stream.length() : Number.NaN;
  };
  assert.equal(length(0), 0);
  assert.ok(Math.abs(length(SPEED) - 1) < 1e-9);
});
