import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { carHull } from '../../sim/world/car-hull.ts';
import { HOLDS_SHAPE } from '../render/pixel-motion.ts';
import { createPuffSheets } from './puff-sheets.ts';
import { CLEARS_SHADE, createTyreSmoke, dustShare, gustAt, puffAlpha, puffSize, rearSmoke, stretchAt, TYRE_SMOKE, type TyrePuff, type TyreSmoke, type TyreSmokeFrame } from './tyre-smoke.ts';
import { SPRAY } from './water-spray.ts';

const STEP = 1 / 60, SPEED = 54, still = new THREE.Matrix4(), rolling = { car: still, vx: 0, vz: SPEED, daylight: 1, braking: 0 }, soaked = { ...rolling, daylight: 0 };
const { dry, dust, wet, drop, older, spread } = TYRE_SMOKE;
const arrived = { loaded: Promise.resolve(), sent: Promise.resolve() };
const smokeOf = (): TyreSmoke => createTyreSmoke(createPuffSheets(() => arrived));
const puffAt = (z: number): TyrePuff => ({ x: 0.9, y: 0.13, z, vx: 0, vz: SPEED, ground: 0, thick: 1, late: 0, car: 0 });
const uniform = ({ object }: TyreSmoke, name: string): unknown => object.material.uniforms[name]?.value;

test('a puff grows all its life and comes and goes over several frames', () => {
  for (const { life: lives, alpha: alphas, start, end, grow } of [dry, dust, wet]) for (const life of lives) for (const alpha of alphas) {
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
  assert.ok(smoke.count >= 12 && smoke.object.geometry.instanceCount === smoke.count);
  for (let i = 1; i < smoke.count; i++) assert.ok(places.getZ(i) < places.getZ(i - 1) + 10);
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

test('a slide at full speed makes thick smoke at the foot of the tyre within a third of a second, torn smoke behind it and none above the car', () => {
  const { rate, thick } = rearSmoke(0.48, SPEED), views = [[0.3, 0.6], [0.3, 1.2], [1.6, 0.3]] as const, runs = 48;
  const left = views.map(() => 0);
  for (let run = 0; run < runs; run++) {
    const smoke = smokeOf(), [places, looks] = ['aPlace', 'aLook'].map((name) => smoke.object.geometry.getAttribute(name));
    let debt = 0, gone = 0;
    for (let time = 0; time < 0.3; time += STEP) {
      gone = SPEED * time;
      for (debt += rate * 0.5 * STEP; debt >= 1; debt--) smoke.puff({ ...puffAt(gone), thick });
      smoke.update(STEP, rolling);
    }
    views.forEach(([up, behind], view) => {
      let through = 1;
      for (let i = 0; i < smoke.count; i++) {
        const off = Math.hypot((places?.getY(i) ?? 0) - up, (places?.getZ(i) ?? 0) - gone + behind) / Math.max((places?.getW(i) ?? 0) * 0.4, 0.001);
        through *= 1 - (looks?.getZ(i) ?? 0) * Math.max(0, 1 - off * off) * 0.8;
      }
      left[view] = (left[view] ?? 0) + through / runs;
    });
  }
  const [near = 1, behind = 1, above = 0] = left;
  assert.ok(near < 0.42 && behind > near && behind < 0.65 && above > 0.95, `${near} ${behind} ${above}`);
});

test('the tyres tear brown dust off a dry road in a fast slide, lower and shorter than the smoke, none off a wet road or on the spot', () => {
  const { more, tint: [red, green, blue] } = TYRE_SMOKE.dusty;
  assert.deepEqual([dustShare(0, 0), dustShare(SPEED, 1), dustShare(SPEED, 0)], [0, 0, more]);
  assert.ok(red > green && green > blue && red < 0.6);
  assert.ok(dust.rise[1] < dry.rise[1] && dust.lift[1] < 0 && dust.life[1] < dry.life[1] && dust.end[1] < dry.end[1] && dust.carry[0] < dry.carry[0] && dust.stretch[0] > dry.stretch[0]);
  const { smoke } = slide(rolling, 0.8), froms = smoke.object.geometry.getAttribute('aFrom'), kinds = Array.from({ length: smoke.count }, (_, i) => froms.getW(i));
  const torn = kinds.filter((kind) => kind === -1).length;
  assert.ok(torn > smoke.count * 0.12 && torn < smoke.count * 0.5 && kinds.every((kind) => kind === 0 || kind === -1), `${torn} of ${smoke.count}`);
});

test('smoke just before the own car never whitens it and comes back softly the further it stands before the car', () => {
  const { player: [near, far], soft, boxes } = TYRE_SMOKE.spare, { fragmentShader } = smokeOf().object.material;
  assert.ok(near >= 0.5 && far - near >= 0.8);
  assert.ok(fragmentShader.includes(`return smoothstep(0.0, ${soft}, min(min(deep.x, deep.y), deep.z)) * (1.0 - smoothstep(near.x, near.y, `) && fragmentShader.includes('alpha *= besideCar(vPlayer, vPlayerRay / metres, '));
  assert.equal(fragmentShader.split('cut = max(cut, insideBox(from, turn, way, pair, near, ').length - 1, boxes.length);
});

const cutOut = (eye: THREE.Vector3, aim: THREE.Vector3): number => Math.max(...TYRE_SMOKE.spare.boxes.map(({ low, high }) => {
  const at = new THREE.Vector3(), deep = (along: number): number => {
    const { x, y, z } = at.lerpVectors(eye, aim, along);
    return Math.min(x - low[0], high[0] - x, y - low[1], high[1] - y, z - low[2], high[2] - z);
  };
  let from = 0, to = 3;
  for (let i = 0; i < 40; i++) {
    const third = (to - from) / 3;
    if (deep(from + third) < deep(to - third)) from += third;
    else to -= third;
  }
  return smoothstep(0, TYRE_SMOKE.spare.soft, deep(from));
}));

test('smoke before the car ends softly at its outline: the tail stays clean, the open road below and beside it keeps its smoke and no edge stands between them', () => {
  const { boxes, soft } = TYRE_SMOKE.spare, aim = new THREE.Vector3(), step = 0.01;
  assert.ok(soft >= 0.2 && boxes.every(({ low, high }) => low.every((from, axis) => (high[axis] ?? 0) - from > soft * 2)));
  for (const eye of [new THREE.Vector3(0, 1.3, -5.6), new THREE.Vector3(-2.7, 1.1, -3.9), new THREE.Vector3(-3.4, 1.2, -2.7)]) {
    const cut = (x: number, y: number, z: number): number => cutOut(eye, aim.set(x, y, z));
    for (const [x, y, z] of [[-0.35, 0.45, -2.05], [0, 0.5, -2.06], [-0.7, 0.74, -2], [-0.84, 0.4, -1.97]] as const) assert.ok(cut(x, y, z) > 0.9, `tail at ${x} ${y} ${z}: ${cut(x, y, z)}`);
    for (const [x, z] of [[0, -2.6], [-0.4, -2.3], [-1.35, -1.4], [-1, -2.1]] as const) assert.ok(cut(x, 0, z) < 0.12, `road at ${x} ${z}: ${cut(x, 0, z)}`);
    for (const height of [0, 0.3, 0.8]) for (let x = -2; x < 2; x += step) {
      const jump = Math.abs(cut(x + step, height, -2.1) - cut(x, height, -2.1));
      assert.ok(jump < 0.15, `a step of ${jump} at ${x} ${height}`);
    }
  }
});

test('smoke climbs and falls with the road of its car, so its foot neither sinks into a hill nor hangs over a descent', () => {
  for (const climb of [-0.06, 0, 0.032, 0.1]) {
    const smoke = smokeOf(), car = new THREE.Matrix4(), [places, froms] = ['aPlace', 'aFrom'].map((name) => smoke.object.geometry.getAttribute(name));
    for (let frame = 0; frame < 24; frame++) {
      const z = frame * SPEED * STEP;
      smoke.update(STEP, { ...rolling, car: car.makeRotationX(-Math.atan(climb)).setPosition(0, climb * z, z) });
      smoke.puff({ ...puffAt(z), y: climb * z + 0.02, ground: climb * z });
    }
    smoke.update(STEP, { ...rolling, car });
    assert.ok(smoke.count > 20);
    for (let i = 0; i < smoke.count; i++) {
      const road = climb * (places?.getZ(i) ?? 0), foot = froms?.getX(i) ?? 0;
      assert.ok(Math.abs(foot - road) < 0.03 && (places?.getY(i) ?? 0) > road, `${foot - road} m off a road that climbs ${climb}`);
    }
  }
});

test('a car that tumbles does not drag its smoke up or down with it', () => {
  const smoke = smokeOf(), froms = smoke.object.geometry.getAttribute('aFrom');
  smoke.puff(puffAt(0));
  for (const lean of [0.6, 1.5, 2.6, Math.PI]) smoke.update(STEP, { ...rolling, car: new THREE.Matrix4().makeRotationX(lean) });
  assert.equal(froms.getX(0), 0);
});

test('the smoke of each rear tyre leaves outwards, so two trails stand beside the car whichever way it points', () => {
  const right = new THREE.Vector3(), born = new THREE.Vector3(), runs = 60;
  for (const yaw of [0, 0.6, 2.4]) for (const hand of [-1, 1]) {
    const smoke = smokeOf(), car = new THREE.Matrix4().makeRotationY(yaw), frame = { ...rolling, car, vz: 0 }, places = smoke.object.geometry.getAttribute('aPlace');
    born.set(hand * 0.93, 0.1, -1.4).applyMatrix4(car);
    right.setFromMatrixColumn(car, 0);
    smoke.update(STEP, frame);
    let aside = 0;
    for (let run = 0; run < runs; run++) {
      smoke.clear();
      smoke.puff({ ...puffAt(born.z), x: born.x, vz: 0 });
      for (let i = 0; i < 12; i++) smoke.update(STEP, frame);
      aside += ((places.getX(0) - born.x) * right.x + (places.getZ(0) - born.z) * right.z) * hand / runs;
    }
    assert.ok(aside > 0.1, `${aside} m at ${yaw} on side ${hand}`);
  }
});

test('by day the upper and sunward puffs are warm and bright, the others cool and dark, so a cloud has two sides', () => {
  const { cool, warm } = TYRE_SMOKE.side, smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace'), flows = smoke.object.geometry.getAttribute('aFlow');
  for (let i = 0; i < 300; i++) smoke.puff(puffAt(0));
  for (let i = 0; i < 10; i++) smoke.update(STEP, rolling);
  const puffs = Array.from({ length: smoke.count }, (_, i) => ({ up: places.getY(i), lit: flows.getW(i) })).sort((a, b) => a.up - b.up), third = Math.floor(puffs.length / 3), mean = (part: typeof puffs): number => part.reduce((sum, { lit }) => sum + lit / part.length, 0);
  assert.ok(puffs.every(({ lit }) => lit >= 0 && lit <= 1) && mean(puffs.slice(-third)) > mean(puffs.slice(0, third)) + 0.2);
  assert.ok(warm[0] > warm[1] && warm[1] > warm[2] && cool[0] < cool[1] && cool[1] < cool[2] && warm[2] > cool[2] * 1.4);
  assert.ok(smoke.object.material.fragmentShader.includes(', vKind.z), vec3(1.0), uDark);'));
});

test('the car throws its shadow through the smoke behind it by day, and smoke fades as a whole before it reaches the lens', () => {
  const { shade, nearFade } = TYRE_SMOKE, { vertexShader } = smokeOf().object.material;
  assert.ok(shade.left > 0.05 && shade.left < 0.4 && shade.soft > 0.2 && shade.low.every((low, axis) => low < (shade.high[axis] ?? 0)));
  assert.ok(vertexShader.includes('vPuff.w *= mix(sunLeft(') && vertexShader.includes(', 1.0, uDark);'));
  assert.ok(nearFade.puff[0] > nearFade.player[0] && nearFade.puff[1] - nearFade.puff[0] > 1);
  assert.ok(vertexShader.includes('if (shown <= 0.0) {'));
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

test('smoke is born small at the foot of the tyre and spares the wheels, the tail lamps, the nose, the bumper and the diffuser, never the air beside them', () => {
  const { spare: { boxes }, tail, contact } = TYRE_SMOKE, { start } = dry, { front, rear } = carHull('player');
  const spared = (x: number, y: number, z: number): boolean => boxes.some(({ low, high }) => [x, y, z].every((at, i) => at > (low[i] ?? 0) && at < (high[i] ?? 0)));
  assert.ok(start[1] < 0.72 && contact[0] < start[0] && Math.abs(contact[1]) < 0.2);
  for (const side of [-1, 1]) {
    assert.ok(spared(side * 1.05, 0.36, -1.33) && spared(side * 0.8, tail.at[1], rear + 0.05) && spared(side * 0.5, 1.1, -0.3) && spared(side * 0.5, 0.25, rear + 0.05) && spared(side * 0.5, 0.7, rear - 0.05) && spared(side * 0.9, 0.3, -1.9) && spared(side * 0.4, 0.4, front - 0.1) && spared(side * 0.9, 0.4, front - 0.7));
    assert.ok(!spared(side * 1.3, 0.3, -1.4) && !spared(side * 0.9, 1.1, -0.3) && !spared(side * 0.5, 0.7, rear - 0.2) && !spared(side * 0.9, 0.4, front - 0.1) && !spared(side * 0.5, 0.01, -1.95));
  }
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
  const { rate, soaked: { more }, capacity } = TYRE_SMOKE, longest = Math.max(dry.life[1] + dust.life[1] * TYRE_SMOKE.dusty.more, wet.life[1] * (1 + more)) * older.life[1] + drop.each * drop.life[1];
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

test('the shutter keeps the shape of the smoke instead of smearing it with the road behind it, and only smoke takes the mark of the picture below zero', () => {
  const { material } = smokeOf().object, marked = (before: number, alpha: number): number => before * (1 - alpha) - alpha;
  for (const [name, value] of Object.entries({ ...HOLDS_SHAPE, ...CLEARS_SHADE })) assert.equal(Reflect.get(material, name), value, name);
  assert.ok(marked(1, 0) === 1 && marked(1, 0.5) === 0 && Math.abs(marked(marked(1, 0.5), 0.5) + 0.5) < 1e-9);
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

const CHASE = { eye: 4.8, near: { dry: TYRE_SMOKE.nearFade.puff[0], wet: 1 }, before: 9.2 };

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
  return { smoke, wets: all.filter((puff) => !puff.drop).map((puff) => puff.wet), drops: all.filter((puff) => puff.drop).length, cover: all.reduce((sum, { size, away, wet }) => sum + (away > (wet > 0.5 ? CHASE.near.wet : CHASE.near.dry) ? (size / away) ** 2 : 0), 0) };
};

test('a dry road gives smoke, a soaked one low sheets of water and drops with little smoke above them', () => {
  const dusty = slide(rolling, 1), rainy = slide(soaked, 1), sheets = rainy.wets.filter((share) => share > 0.9).length;
  assert.ok(dusty.drops === 0 && dusty.wets.every((share) => share === 0));
  assert.ok(rainy.drops > 12 && sheets > rainy.wets.length * 0.75 && sheets < rainy.wets.length, `${rainy.drops} drops, ${sheets} of ${rainy.wets.length}`);
  assert.ok(wet.lift[1] < 0 && dry.lift[0] > 0 && wet.end[1] < dry.end[1] * 0.75 && wet.alpha[1] * (wet.start[1] / wet.end[1]) ** wet.thins < dry.alpha[0]);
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
  assert.ok(Math.min(...shares) > 0.25 && Math.max(...shares) < 1.75 && Math.max(...shares) - Math.min(...shares) > 0.5);
  shares.forEach((share, i) => assert.ok(i === 0 || Math.abs(share - (shares[i - 1] ?? 0)) < 0.25));
});

test('seen from behind the car a long slide covers less of the picture than the first smoke of this game did, on a wet road less again', () => {
  const runs = Array.from({ length: 12 }, () => 1), mean = (frame: TyreSmokeFrame): number => runs.reduce((sum) => sum + slide(frame, 0.9).cover, 0) / runs.length, dusty = mean(rolling), rainy = mean(soaked);
  assert.ok(dusty < CHASE.before * 0.85 && rainy < dusty * 0.95, `${dusty} dry, ${rainy} wet`);
});
