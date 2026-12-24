import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { carHull } from '../../sim/world/car-hull.ts';
import { HOLDS_SHAPE } from '../render/pixel-motion.ts';
import { createPuffSheets } from './puff-sheets.ts';
import { createTyreSmoke, gustAt, puffAlpha, puffSize, rearSmoke, rushShare, stretchAt, TYRE_SMOKE, type TyrePuff, type TyreSmoke, type TyreSmokeFrame } from './tyre-smoke.ts';
import { SPRAY } from './water-spray.ts';

const STEP = 1 / 60, SPEED = 54, still = new THREE.Matrix4(), rolling = { car: still, vx: 0, vz: SPEED, daylight: 1, braking: 0 }, soaked = { ...rolling, daylight: 0 };
const { dry, wet, drop, older, spread } = TYRE_SMOKE;
const arrived = { loaded: Promise.resolve(), sent: Promise.resolve() };
const smokeOf = (): TyreSmoke => createTyreSmoke(createPuffSheets(() => arrived));
const puffAt = (z: number): TyrePuff => ({ x: 0.9, y: 0.13, z, vx: 0, vz: SPEED, ground: 0, thick: 1, late: 0, car: 0 });
const uniform = ({ object }: TyreSmoke, name: string): unknown => object.material.uniforms[name]?.value;

test('a puff grows all its life and comes and goes over several frames', () => {
  for (const { life: lives, alpha: alphas, start, end, grow } of [dry, wet]) for (const life of lives) for (const alpha of alphas) {
    let size = puffSize(start[0], end[1], 0, grow), shown = 0;
    for (let age = STEP; age < life + STEP; age += STEP) {
      const grown = puffSize(start[0], end[1], age, grow), next = puffAlpha(alpha, Math.min(age, life), life);
      assert.ok(grown > size && grown - size < 0.2 && Math.abs(next - shown) < 0.3);
      size = grown;
      shown = next;
    }
    assert.ok(size > end[0] && shown < 1e-6);
  }
});

test('smoke stays above the road, falls behind the car that made it and is gone after its life', () => {
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace');
  smoke.puff(puffAt(0));
  for (let time = STEP; time < dry.life[0] * older.life[0]; time += STEP) {
    smoke.update(STEP, rolling);
    assert.ok(places.getY(0) >= places.getW(0) * TYRE_SMOKE.sit - 1e-6);
    if (time > 0.5) assert.ok(SPEED * time - places.getZ(0) > 5);
  }
  for (let time = 0; time < dry.life[1] * older.life[1]; time += STEP) smoke.update(STEP, rolling);
  assert.deepEqual([smoke.count, smoke.object.geometry.instanceCount], [0, 0]);
});

test('a new puff starts at the tyre at any frame rate, never ahead of it', () => {
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace');
  for (const frame of [1 / 120, 1 / 60, 1 / 20, 1 / 10]) for (const share of [0, 0.3, 0.7, 1]) {
    const late = frame * share;
    smoke.clear();
    smoke.puff({ ...puffAt(-SPEED * late), late });
    smoke.update(frame, rolling);
    const behind = -places.getZ(0), aside = dry.aside * late + 1e-6;
    assert.ok(behind >= SPEED * (1 - dry.carry[1]) * late - aside && behind <= SPEED * (1 - dry.carry[0]) * late + aside, `${frame} ${share}: ${behind}`);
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
      const { rate, thick } = rearSmoke(demand, speed), apart = speed * (1 - dry.carry[0]) / (rate / 2), drawn = 1 + stretchAt(dry.stretch, dry.loosen, 0) * smoothstep(...TYRE_SMOKE.streams, speed);
      assert.ok(apart < dry.start[0] * drawn * 1.1, `${demand} at ${speed}: ${apart}`);
      assert.ok(thick >= before && thick - before < 0.12, `${demand}: ${before} to ${thick}`);
      before = thick;
    }
  }
});

test('dry smoke spreads over more road the faster the car slides, so it is a veil at full speed and thick only in a slow slide', () => {
  assert.deepEqual([rushShare(0, 0), rushShare(15, 0), rushShare(80, 1)], [1, 1, 1]);
  for (let speed = 0; speed < 90; speed++) assert.ok(rushShare(speed + 1, 0) <= rushShare(speed, 0) && rushShare(speed, 0) - rushShare(speed + 1, 0) < 0.04, `${speed}`);
  assert.ok(rushShare(SPEED, 0) * dry.alpha[1] < 0.25 && rushShare(SPEED, 0) * dry.alpha[0] > 0.08);
});

test('a burnout on the spot stays cheap: few small puffs, because none of them falls behind', () => {
  const { life, end } = dry, metres = (speed: number, size: number, lasts: number): number => rearSmoke(1, speed).rate * life[1] * lasts * (end[1] * size) ** 2;
  assert.ok(metres(0, spread.size, spread.life) < metres(TYRE_SMOKE.push.fast, 1, 1) * 0.04);
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace'), grown = (speed: number): number => {
    smoke.clear();
    smoke.puff({ ...puffAt(0), vz: speed });
    for (let time = 0; time < life[0] * older.life[0] * spread.life - STEP * 2; time += STEP) smoke.update(STEP, { ...rolling, vz: speed });
    return places.getW(0);
  };
  assert.ok(grown(0) < end[1] * spread.size && grown(SPEED) > end[0] * 0.7);
});

test('smoke is born small at the foot of the tyre, spares the wheels, the tail lamps, the nose and the bumper down to its lip and may cross the corners beside them', () => {
  const { spare: { boxes }, tail, contact } = TYRE_SMOKE, { start } = dry, { halfWidth, front, rear, tall } = carHull('player');
  const spared = (x: number, y: number, z: number): boolean => boxes.some(({ low, high }) => [x / halfWidth, y / tall, (z * 2 - front - rear) / (front - rear)].every((at, i) => at > (low[i] ?? 0) && at < (high[i] ?? 0)));
  assert.ok(start[1] < 0.72 && contact[0] < start[0] && Math.abs(contact[1]) < 0.2);
  for (const side of [-1, 1]) {
    assert.ok(spared(side * 1.05, 0.36, -1.33) && spared(side * 0.8, tail.at[1], rear + 0.05) && spared(side * 0.5, 1.1, -0.3) && spared(side * 0.5, 0.25, rear + 0.05) && spared(side * 0.4, 0.4, front - 0.1) && spared(side * 0.9, 0.4, front - 0.7));
    assert.ok(!spared(side * 0.9, 0.3, -1.9) && !spared(side * 0.93, 0.02, -1.5) && !spared(side * 0.9, 1.05, -0.3) && !spared(side * 0.5, 0.7, rear - 0.05) && !spared(side * 0.9, 0.4, front - 0.1));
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
  const { rate, soaked: { more }, capacity } = TYRE_SMOKE, longest = Math.max(dry.life[1], wet.life[1] * (1 + more)) * older.life[1] + drop.each * drop.life[1];
  assert.ok(rate * longest < capacity, `${rate * longest}`);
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

test('smoke is drawn out along the way only while the car moves, and gathers into billows as it grows older', () => {
  const smoke = smokeOf(), flows = smoke.object.geometry.getAttribute('aFlow'), length = (speed: number, frames: number): number => {
    smoke.clear();
    smoke.puff({ ...puffAt(0), vz: speed });
    for (let i = 0; i < frames; i++) smoke.update(STEP, { ...rolling, vz: speed });
    return Math.hypot(flows.getX(0), flows.getY(0), flows.getZ(0));
  };
  assert.equal(length(0, 1), 0);
  assert.ok(Math.abs(length(SPEED, 1) - dry.stretch[0]) < 1e-5);
  assert.ok(length(SPEED, 30) < dry.stretch[0] * 0.4);
});

const CHASE = { eye: 4.8, near: 1, before: 9.2 };

const slide = (frame: TyreSmokeFrame, seconds: number): { smoke: TyreSmoke; wets: number[]; drops: number; cover: number } => {
  const smoke = smokeOf(), { rate } = rearSmoke(1, SPEED), [places, froms] = ['aPlace', 'aFrom'].map((name) => smoke.object.geometry.getAttribute(name));
  let debt = 0, gone = 0;
  smoke.puff(puffAt(0));
  smoke.update(STEP, frame);
  for (let time = STEP; time < seconds; time += STEP) {
    for (debt += rate * STEP; debt >= 1; debt--) smoke.puff(puffAt(SPEED * time));
    smoke.update(STEP, frame);
    gone = SPEED * time;
  }
  const all = Array.from({ length: smoke.count }, (_, i) => ({ size: places?.getW(i) ?? 0, wet: froms?.getZ(i) ?? 0, drop: froms?.getW(i) === 1, away: CHASE.eye - gone + (places?.getZ(i) ?? 0) }));
  return { smoke, wets: all.filter((puff) => !puff.drop).map((puff) => puff.wet), drops: all.filter((puff) => puff.drop).length, cover: all.reduce((sum, { size, away }) => sum + (away > CHASE.near ? (size / away) ** 2 : 0), 0) };
};

test('a dry road gives smoke, a soaked one low sheets of water and drops with little smoke above them', () => {
  const dusty = slide(rolling, 1), rainy = slide(soaked, 1), sheets = rainy.wets.filter((share) => share > 0.9).length;
  assert.ok(dusty.drops === 0 && dusty.wets.every((share) => share === 0));
  assert.ok(rainy.drops > 12 && sheets > rainy.wets.length * 0.75 && sheets < rainy.wets.length, `${rainy.drops} drops, ${sheets} of ${rainy.wets.length}`);
  assert.ok(wet.lift[1] < 0 && dry.lift[0] > 0 && wet.end[1] < dry.end[1] * 0.6 && wet.alpha[1] * (wet.start[1] / wet.end[1]) ** wet.thins < dry.alpha[0]);
});

test('a dry tunnel at night keeps its smoke dry when the caller says how wet the road is', () => {
  const { wets, drops } = slide({ ...soaked, wet: 0 }, 0.5);
  assert.ok(wets.length > 10 && drops === 0 && wets.every((share) => share === 0));
  assert.ok(slide({ ...soaked, wet: SPRAY.wet[1] }, 0.5).drops > 10);
  assert.deepEqual(TYRE_SMOKE.soaked.over, SPRAY.wet);
});

test('drops are thin and gone before they fall back onto the road', () => {
  const { smoke } = slide(soaked, 0.4), places = smoke.object.geometry.getAttribute('aPlace'), froms = smoke.object.geometry.getAttribute('aFrom'), { y: start } = puffAt(0);
  let seen = 0;
  for (let i = 0; i < smoke.count; i++) if (froms.getW(i) === 1) {
    seen++;
    assert.ok(places.getW(i) <= drop.wide[1] && places.getY(i) > start * 0.65, `drop ${i} at ${places.getY(i)} m`);
  }
  assert.ok(seen > 5);
});

test('the smoke thickens and thins as it leaves the tyre, never all at once', () => {
  const shares = Array.from({ length: 240 }, (_, i) => gustAt(i * STEP));
  assert.ok(Math.min(...shares) > 0.5 && Math.max(...shares) < 1.5 && Math.max(...shares) - Math.min(...shares) > 0.5);
  shares.forEach((share, i) => assert.ok(i === 0 || Math.abs(share - (shares[i - 1] ?? 0)) < 0.25));
});

test('seen from behind the car a long slide covers less of the picture than the first smoke of this game did, on a wet road less again', () => {
  const runs = Array.from({ length: 12 }, () => 1), mean = (frame: TyreSmokeFrame): number => runs.reduce((sum) => sum + slide(frame, 0.9).cover, 0) / runs.length, dusty = mean(rolling), rainy = mean(soaked);
  assert.ok(dusty < CHASE.before * 0.85 && rainy < dusty * 0.95, `${dusty} dry, ${rainy} wet`);
});
