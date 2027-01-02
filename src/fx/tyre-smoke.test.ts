import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { carHull } from '../../sim/world/car-hull.ts';
import { HOLDS_SHAPE } from '../render/pixel-motion.ts';
import { STAGE_AWAKE } from '../render/stage.ts';
import { CLOUD_SHADE, CLOUD_SHADE_GLSL, cloudSunAt } from '../world/mirage/cloud-shade.ts';
import { glslNumber } from '../world/mirage/glsl.ts';
import { FIRE } from '../world/exhaust-backfire.ts';
import { EMBERS } from '../world/exhaust-embers.ts';
import { seededRandom } from '../world/random.ts';
import { FULL_OUTLINE, outlineCorners, PUFF_OUTLINES } from './puff-outlines.ts';
import { createPuffSheets } from './puff-sheets.ts';
import { SMOKE_WISPS, smokeWisps } from './smoke-wisps.ts';
import { CLEARS_SHADE, createTyreSmoke, dustShare, gustAt, pictureAt, puffAlpha, puffSize, rearSmoke, stretchAt, TYRE_SMOKE, type TyrePuff, type TyreSmoke, type TyreSmokeFrame, wetShare } from './tyre-smoke.ts';
import { SPRAY } from './water-spray.ts';

type Range = [number, number];

const STEP = 1 / 60, SPEED = 54, still = new THREE.Matrix4(), rolling = { car: still, vx: 0, vz: SPEED, daylight: 1, braking: 0 }, soaked = { ...rolling, daylight: 0 };
const { crumb, dry, dust, wet, drop, older, spread, wraps } = TYRE_SMOKE;
const arrived = { loaded: Promise.resolve(), sent: Promise.resolve() };
const smokeOf = (): TyreSmoke => createTyreSmoke(createPuffSheets(() => arrived));
const puffAt = (z: number): TyrePuff => ({ x: 0.9, y: 0.13, z, vx: 0, vz: SPEED, ground: 0, thick: 1, late: 0, car: 0 });
const uniform = ({ object }: TyreSmoke, name: string): unknown => object.material.uniforms[name]?.value;
const drawn = ({ count, shaded }: TyreSmoke): number[] => Array.from({ length: count }, (_, i) => shaded + i);
const kindOf = (smoke: TyreSmoke, kind: number): number[] => drawn(smoke).filter((i) => smoke.object.geometry.getAttribute('aFrom').getW(i) === kind);

test('a puff grows all its life and comes and goes over several frames', () => {
  for (const { life: lives, alpha: alphas, start, end, grow: slow } of [dry, dust, wet]) for (const grow of [slow, slow * spread.grow]) for (const life of lives) for (const alpha of alphas) {
    let size = puffSize(start[0], end[1], 0, grow), shown = 0;
    for (let age = STEP; age < life + STEP; age += STEP) {
      const grown = puffSize(start[0], end[1], age, grow), next = puffAlpha(alpha, Math.min(age, life), life);
      assert.ok(grown > size && grown - size < 0.3 && Math.abs(next - shown) < 1 / 3);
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
    assert.ok(places.getY(smoke.shaded) >= places.getW(smoke.shaded) * TYRE_SMOKE.sit - 1e-6);
    if (time > 0.5) assert.ok(SPEED * time - places.getZ(smoke.shaded) > 5);
  }
  for (let time = 0; time < dry.life[1] * older.life[1]; time += STEP) smoke.update(STEP, rolling);
  assert.deepEqual([smoke.count, smoke.object.geometry.instanceCount], [0, 0]);
});

test('a new puff starts within a hand of the foot of the tyre at any frame rate, wraps part of it and is left behind by the next frame', () => {
  assert.ok(wraps.ahead[1] < 0.34 && wraps.beside[1] < 0.34 && wraps.beside[1] > -wraps.beside[0] * 2);
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace');
  for (const frame of [1 / 120, 1 / 60, 1 / 20, 1 / 10]) for (const share of [0, 0.3, 0.7, 1]) {
    const late = frame * share;
    smoke.clear();
    smoke.puff({ ...puffAt(-SPEED * late), late });
    smoke.update(frame, rolling);
    const behind = -places.getZ(smoke.shaded), aside = dry.aside * late + 1e-6;
    assert.ok(behind >= SPEED * (1 - dry.carry[1]) * late - aside - wraps.ahead[1] && behind <= SPEED * (1 - dry.carry[0]) * late + aside - wraps.ahead[0], `${frame} ${share}: ${behind}`);
    smoke.update(frame, rolling);
    assert.ok(places.getZ(smoke.shaded) + behind > SPEED * frame * 0.6);
  }
});

test('the newest smoke is drawn first, so the older smoke nearer to the camera lies over it', () => {
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace');
  for (let i = 0; i < 12; i++) {
    smoke.puff(puffAt(i * 40));
    smoke.update(STEP, rolling);
  }
  assert.ok(smoke.count >= 12 && smoke.object.geometry.instanceCount === smoke.shaded + smoke.count);
  for (const i of drawn(smoke).slice(1)) assert.ok(places.getZ(i) < places.getZ(i - 1) + 10);
});

test('a weak slide makes thinner smoke, never single balls: at any demand and speed the new puffs of a tyre overlap', () => {
  assert.deepEqual([rearSmoke(0, 80), rearSmoke(1, 80)], [{ rate: 0, thick: 0 }, { rate: TYRE_SMOKE.rate, thick: 1 }]);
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

test('smoke follows the metres slid and not the seconds, until a tyre gives its most', () => {
  const { rate, push: { still: idle, metre } } = TYRE_SMOKE;
  for (const speed of [10, 25, 35, 40]) assert.ok(Math.abs((rearSmoke(1, speed).rate - idle) / speed - metre) < 1e-9);
  assert.ok(rearSmoke(1, 40).rate > rate * 0.95 && rearSmoke(1, 40).rate <= rate && rearSmoke(1, 90).rate === rate);
});

test('a soaked road throws no more water than before the dry smoke grew, at any speed', () => {
  for (const [speed, before] of [[10, 29], [20, 46], [30, 67], [40, 88], [54, 111], [62, 115]] as const) {
    const now = rearSmoke(1, speed).rate * wetShare(speed, 1);
    assert.ok(Math.abs(now / before - 1) < 0.06, `${now} for ${before} at ${speed}`);
    assert.equal(wetShare(speed, 0), 1);
  }
});

test('full and thin pictures follow one another evenly on each tyre, so no part of a plume is thin by chance', () => {
  const smoke = smokeOf(), { thin, full } = TYRE_SMOKE.cells, few: readonly number[] = thin, [places, looks, froms] = ['aPlace', 'aLook', 'aFrom'].map((name) => smoke.object.geometry.getAttribute(name));
  for (let i = 0; i < 200; i++) smoke.puff({ ...puffAt(0), x: i % 2 ? 0.9 : -0.9 });
  smoke.update(STEP, rolling);
  const born = drawn(smoke).filter((i) => froms?.getW(i) === 0);
  for (const hand of [1, -1]) {
    const pictures = born.filter((i) => Math.sign(places?.getX(i) ?? 0) === hand).map((i) => looks?.getX(i) ?? -1);
    assert.ok(pictures.length === 100 && [...thin, ...full].every((picture) => pictures.includes(picture)));
    for (let from = 0; from + 10 <= pictures.length; from++) {
      const sparse = pictures.slice(from, from + 10).filter((picture) => few.includes(picture)).length;
      assert.ok(sparse >= 2 && sparse <= 4, `${sparse} thin pictures of ten: ${pictures.slice(from, from + 10)}`);
    }
  }
  assert.deepEqual([pictureAt(0, 0.4), pictureAt(0.4, 0.4), pictureAt(1, 0.4), pictureAt(0.5, 0), pictureAt(0.99, 1)], [thin[0], full[0], full[11], full[6], thin[3]]);
});

test('high and low births are mixed evenly on each tyre, so no part of a plume is thin by chance', () => {
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace'), from = { ...puffAt(0), y: 0.5, vz: 0 }, each = 12, heights = Array.from({ length: 200 }, () => {
    smoke.clear();
    for (let i = 0; i < each * 2; i++) smoke.puff(from);
    for (let i = 0; i < 2; i++) smoke.update(STEP, { ...rolling, vz: 0 });
    return kindOf(smoke, 0).filter((_, i) => i % 2 === 0).reduce((sum, i) => sum + (places.getY(i) - from.y) / each, 0);
  });
  const middle = heights.reduce((sum, up) => sum + up / heights.length, 0), apart = Math.sqrt(heights.reduce((sum, up) => sum + (up - middle) ** 2 / heights.length, 0));
  assert.ok(apart < middle * 0.1, `${apart} m apart around ${middle} m`);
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
      for (const i of drawn(smoke)) {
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
  assert.ok(red > green && green > blue && red < 0.7);
  assert.ok(dust.rise[1] < dry.rise[1] && dust.lift[1] < 0 && dust.life[1] < dry.life[1] && dust.end[1] < dry.end[1] && dust.carry[0] < dry.carry[0] && dust.stretch[0] > dry.stretch[0]);
  const { smoke } = slide(rolling, 0.8), torn = kindOf(smoke, -1).length, plume = torn + kindOf(smoke, 0).length;
  assert.ok(torn > plume * 0.2 && torn < plume * 0.55 && plume + kindOf(smoke, 1).length === smoke.count, `${torn} of ${plume}`);
});

test('a dry slide throws a few small dark crumbs of rubber that fall back at once, a soaked one none', () => {
  const { smoke } = slide(rolling, 0.8), [places, looks, froms] = ['aPlace', 'aLook', 'aFrom'].map((name) => smoke.object.geometry.getAttribute(name)), crumbs = kindOf(smoke, 1);
  assert.ok(crumbs.length > 3 && crumbs.length < smoke.count * 0.25, `${crumbs.length} of ${smoke.count}`);
  for (const i of crumbs) assert.ok(froms?.getZ(i) === 0 && (places?.getW(i) ?? 1) <= crumb.wide[1] && (places?.getY(i) ?? 9) < 1.2 && (looks?.getZ(i) ?? 2) <= 1);
  assert.ok(crumb.dark < 0.1 && smoke.object.material.fragmentShader.includes(`vec3(vKind.x > 0.0 ? ${glslNumber(drop.glint)} : ${glslNumber(crumb.dark)})`));
  const { smoke: rainy } = slide(soaked, 0.8);
  assert.ok(kindOf(rainy, 1).every((i) => rainy.object.geometry.getAttribute('aFrom').getZ(i) > 0));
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
    for (const i of drawn(smoke)) {
      const road = climb * (places?.getZ(i) ?? 0), foot = froms?.getX(i) ?? 0;
      assert.ok(Math.abs(foot - road) < 0.03 && (places?.getY(i) ?? 0) > road, `${foot - road} m off a road that climbs ${climb}`);
    }
  }
});

test('a car that tumbles does not drag its smoke up or down with it', () => {
  const smoke = smokeOf(), froms = smoke.object.geometry.getAttribute('aFrom');
  smoke.puff(puffAt(0));
  for (const lean of [0.6, 1.5, 2.6, Math.PI]) smoke.update(STEP, { ...rolling, car: new THREE.Matrix4().makeRotationX(lean) });
  assert.equal(froms.getX(smoke.shaded), 0);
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
      aside += ((places.getX(smoke.shaded) - born.x) * right.x + (places.getZ(smoke.shaded) - born.z) * right.z) * hand / runs;
    }
    assert.ok(aside > 0.1, `${aside} m at ${yaw} on side ${hand}`);
  }
});

test('by day the upper and sunward puffs take the warm sun and the others keep the cool light of the sky, so a cloud has two sides, and thrown water stays grey', () => {
  const { side: { dim, near, open, own, shaded, sunlit, tall }, day: { key, air } } = TYRE_SMOKE, smoke = smokeOf(), [places, flows, froms] = ['aPlace', 'aFlow', 'aFrom'].map((name) => smoke.object.geometry.getAttribute(name)), { vertexShader, fragmentShader } = smoke.object.material;
  for (let i = 0; i < 300; i++) smoke.puff(puffAt(0));
  for (let i = 0; i < 10; i++) smoke.update(STEP, rolling);
  const puffs = drawn(smoke).map((i) => ({ up: places?.getY(i) ?? 0, lit: flows?.getW(i) ?? 0, kind: froms?.getW(i) })).filter(({ kind }) => kind === 0).sort((a, b) => a.up - b.up), third = Math.floor(puffs.length / 3), mean = (part: typeof puffs): number => part.reduce((sum, { lit }) => sum + lit / part.length, 0);
  assert.ok(puffs.every(({ lit }) => lit >= 0 && lit <= 1) && mean(puffs.slice(-third)) > mean(puffs.slice(0, third)) + 0.12);
  assert.ok(key[0] > key[1] && key[1] > key[2] && air[0] < air[1] && air[1] < air[2] && sunlit > shaded * 5 && open > dim && dim > shaded);
  assert.ok(own < tall && near < tall && vertexShader.includes(`aFlow.w * ${glslNumber(own)} + (above * ${glslNumber(tall)} + dot(off.xz, `) && fragmentShader.includes('float facing = mix(clamp(vKind.z, 0.0, 1.0), 0.5, vKind.x);'), 'the light goes by the height in the plume more than by the single puff');
});

test('a cloud by day is torn and lit through, never one solid white wall: dim where it is thick, bright at its thin rims and thinner the higher it hangs', () => {
  const { back: { least, most, thick }, thinning } = TYRE_SMOKE, through = (cover: number): number => least + most * Math.exp(-cover * thick.day), left = (above: number): number => thinning.least + (1 - thinning.least) * Math.exp(-above * thinning.per);
  assert.ok(through(1) < through(0.1) * 0.2 && left(0) === 1 && left(0.6) < 0.5 && left(9) >= thinning.least);
  assert.ok(dry.wisps >= 0.3 && dry.stretch[0] > 1.2 && thick.dark < thick.day);
});

test('the wisps belong to the trail and not to one puff: neighbours share them wherever they drift, and each wisp is bright towards the sun, dark on the other side and never glows', ({ mock }) => {
  mock.method(Math, 'random', seededRandom(5));
  const { billow: { across, along, calms, crease, held, least, relief, round, sky, skyward, small, smooth, tear, thin, under, warp }, side: { sunlit }, day: { key } } = TYRE_SMOKE, smoke = smokeOf(), { vertexShader, fragmentShader } = smoke.object.material;
  assert.equal(uniform(smoke, 'tLumps'), smokeWisps());
  assert.ok(relief > 1 && round > 0.05 && round < 0.2 && least > 0 && least < 0.5 && tear > 0.2 && warp > 0 && thin.born - TYRE_SMOKE.worn * thin.opens < thin.born * 0.5 && thin.most > thin.least * 3 && along * 3 < across);
  assert.ok(under[0] < 0.75 && under[0] > under[1] && under[1] > under[2] && skyward[0] + skyward[1] < 1.2 && [calms.old * TYRE_SMOKE.worn, calms.wet].every((calm) => calm > 0.3 && calm < 0.7) && calms.dark < calms.wet, 'an underside is dim and takes the warm road, a top the cool sky, and old or wet smoke is softer');
  assert.ok(vertexShader.includes('runs = ahead * aTrail.y + beside * ') && fragmentShader.includes(`max(1.0 + dot(bump, vLump.zw) * ${glslNumber(relief)} + dot(vAt.zw, vKey.xy) * ${glslNumber(round)}, ${glslNumber(least)})`));
  assert.ok(small.times > 2 && small.born > small.old && small.born < 0.65 && fragmentShader.includes(`texture2D(tLumps, lies * ${glslNumber(small.times)} + ${glslNumber(small.apart)}`), 'at the tyre the threads are finer than further back');
  assert.ok(thin.wet < thin.born * 0.75 && smooth.wet > 0.5 && fragmentShader.includes(`vKind.x * ${glslNumber(smooth.wet)}`), 'spray has no hard threads');
  assert.ok(fragmentShader.includes(`smoothstep(${glslNumber(TYRE_SMOKE.soaked.stays)}, 1.0, vKind.x)`) && !fragmentShader.includes('step(0.5, vKind.x)'), 'on a road that is half wet, one puff runs over into the next without a switch');
  const brightest = ((1 + relief + round) * crease[1] * sunlit + TYRE_SMOKE.through.strength) * key[0], seen = brightest / (1 + brightest * held);
  assert.ok(seen < 2.4 && brightest > seen * 2 && fragmentShader.includes(`light /= 1.0 + light.r * ${glslNumber(held)} * (1.0 - uDark) * (1.0 - drop);`), `${brightest} held to ${seen}`);
  const [places, froms, trails] = ['aPlace', 'aFrom', 'aTrail'].map((name) => smoke.object.geometry.getAttribute(name));
  let gone = 0;
  for (let frame = 0; frame < 60; frame++) {
    smoke.update(STEP, rolling);
    gone += SPEED * STEP;
    smoke.puff(puffAt(gone));
  }
  smoke.update(STEP, rolling);
  const trail = drawn(smoke).filter((i) => froms?.getW(i) === 0), apart = trail.slice(1).map((i, nth) => {
    const next = trail[nth] ?? i, off = (trails?.getX(i) ?? 0) + ((places?.getZ(next) ?? 0) - (places?.getZ(i) ?? 0)) * (trails?.getY(i) ?? 0) - (trails?.getX(next) ?? 0);
    return Math.abs(off - Math.round(off));
  });
  assert.ok(apart.length > 30 && apart.reduce((sum, off) => sum + off / apart.length, 0) < 0.16, `${apart.reduce((sum, off) => sum + off / apart.length, 0)} of a picture apart`);
});

test('smoke by day is soft and never looks like crumpled paper: a crease keeps more than half of the light beside it, and no puff covers what is behind it, not even in the strongest gust', () => {
  const { across, crease, relief, sky, soft, thin } = TYRE_SMOKE.billow, strongest = Math.max(...Array.from({ length: 20_000 }, (_, i) => gustAt(i / 1000, dry.gust)));
  for (const [deep, high] of [crease, sky]) assert.ok(deep > 0.5 && deep * 2 > high && deep * 1.5 < high, `${deep} to ${high}`);
  assert.ok(relief < 1.5 && 2 ** soft / SMOKE_WISPS.size / across > 0.02, 'no thread is finer than two centimetres');
  assert.ok(Math.max(thin.born, thin.most) <= 1.3, 'a picture that is made much denser than it is loses its feathered rim');
  assert.ok(strongest > 1.25 && strongest <= 1 + dry.gust && dry.alpha[1] * strongest < 0.9 && dry.alpha[0] > 0.3, `${dry.alpha[1] * strongest} at most`);
});

test('by day the smoke throws a soft shadow on the road, away from the sun and under all smoke, and none at night', () => {
  const { every, alpha, lift, furthest } = TYRE_SMOKE.shadow, [sunX, , sunZ] = TYRE_SMOKE.day.way, smoke = smokeOf(), [places, looks, froms] = ['aPlace', 'aLook', 'aFrom'].map((name) => smoke.object.geometry.getAttribute(name)), ground = 2, born = 200;
  for (let i = 0; i < born; i++) smoke.puff({ ...puffAt(0), y: ground + 1, ground });
  for (let i = 0; i < 12; i++) smoke.update(STEP, rolling);
  const towards = (from: number[]): number => from.reduce((sum, i) => sum + ((places?.getX(i) ?? 0) * sunX + (places?.getZ(i) ?? 0) * sunZ) / from.length, 0), shadows = Array.from({ length: smoke.shaded }, (_, i) => i);
  assert.ok(Math.abs(shadows.length - born / every) <= 1 && smoke.object.geometry.instanceCount === smoke.shaded + smoke.count);
  for (const i of shadows) assert.ok(froms?.getW(i) === 2 && Math.abs((places?.getY(i) ?? 0) - ground - lift) < 1e-4 && (looks?.getZ(i) ?? 1) <= alpha);
  assert.ok(drawn(smoke).every((i) => (froms?.getW(i) ?? 2) < 2) && towards(shadows) < towards(drawn(smoke).filter((i) => froms?.getW(i) === 0)) - 0.2 && towards(shadows) > towards(drawn(smoke)) - furthest);
  smoke.update(STEP, { ...rolling, daylight: 0, wet: 0 });
  assert.deepEqual([smoke.shaded, smoke.object.geometry.instanceCount], [0, smoke.count]);
});

test('under a cloud the smoke loses the same sun as the land and throws a fainter shadow, and at night no cloud counts', () => {
  const [x, y, z] = TYRE_SMOKE.day.way, sun = { x, y, z }, born = 300, places = Array.from({ length: 900 }, (_, i) => ({ x: (i % 30) * 10, z: Math.floor(i / 30) * 10 }));
  const light = (at: { readonly x: number; readonly z: number }): number => cloudSunAt(at.x, 0, at.z, sun), open = places.reduce((best, at) => light(at) > light(best) ? at : best), under = places.reduce((best, at) => light(at) < light(best) ? at : best);
  const cast = (at: { readonly x: number; readonly z: number }): number => {
    const smoke = smokeOf(), looks = smoke.object.geometry.getAttribute('aLook');
    for (let i = 0; i < born; i++) smoke.puff({ ...puffAt(at.z), x: at.x, vz: 0 });
    for (let i = 0; i < 6; i++) smoke.update(STEP, { ...rolling, vz: 0 });
    return Array.from({ length: smoke.shaded }, (_, i) => looks.getZ(i)).reduce((sum, strength) => sum + strength, 0);
  };
  assert.ok(light(open) > 0.99 && light(under) < CLOUD_SHADE.left + 0.01);
  const share = cast(under) / cast(open);
  assert.ok(share > CLOUD_SHADE.left * 0.6 && share < CLOUD_SHADE.left * 1.5, `${share} of the shadow left`);
  const { vertexShader } = smokeOf().object.material;
  assert.ok(vertexShader.includes(CLOUD_SHADE_GLSL) && /mix\(cloudSun\(place, vec3\([^)]*\)\), 1\.0, uDark\)\);/.test(vertexShader));
});

test('no puff has an outline of its own: each one, young or old, fades from its middle to its rim', () => {
  const { feather: { born, old }, rim } = TYRE_SMOKE.soft, left = (outward: number, over: number): number => smoothstep(0, over, 1 - outward * outward) * (1 - smoothstep(rim, 1, outward));
  assert.ok(born > old * 1.5 && TYRE_SMOKE.billow.thin.born < 1 && TYRE_SMOKE.billow.tears.born > 0.5, 'fresh smoke at the tyre is torn and soft, never a white ribbon with an edge');
  for (const over of [born, old]) assert.ok(over > 0.3 && over <= 1 && left(0, over) === 1 && left(0.35, over) === 1 && left(0.85, over) < 0.7 && left(0.95, over) < 0.1, `a rim over ${over}`);
  assert.ok(smokeOf().object.material.fragmentShader.includes(`smoothstep(0.0, mix(mix(${glslNumber(born)}, ${glslNumber(old)}, min(vPuff.y * ${glslNumber(TYRE_SMOKE.billow.thin.opens)}, 1.0)), 1.0, vKind.x), bead)`));
});

test('a puff too faint to be seen is not drawn at all, and none comes or goes with a step', () => {
  const { cut, nearFade } = TYRE_SMOKE, { vertexShader } = smokeOf().object.material;
  assert.ok(cut.faint > cut.shown && cut.faint < 0.02 && nearFade.widest <= 0.56 && vertexShader.includes(`1.0, aFrom.z) - ${glslNumber(cut.faint)};`));
});

test('a soaked road gives only a low, faint mist beside the water, and the water of a rival stays lower and thinner than that of the player', () => {
  const rainy = { ...soaked, wet: 1 }, thrown = (car: number): { water: Range; mist: Range } => {
    const smoke = smokeOf(), water: Range = [0, 0], mist: Range = [0, 0], [places, looks, froms] = ['aPlace', 'aLook', 'aFrom'].map((name) => smoke.object.geometry.getAttribute(name));
    smoke.update(STEP, rainy);
    for (let frame = 0; frame < 240; frame++) {
      for (let puff = 0; puff < 2; puff++) smoke.puff({ ...puffAt(SPEED * STEP * frame), car });
      smoke.update(STEP, rainy);
      for (const i of drawn(smoke)) if (froms?.getW(i) === 0) {
        const kind = froms.getZ(i) > 0.9 ? water : mist;
        kind[0] = Math.max(kind[0], places?.getY(i) ?? 0);
        kind[1] = Math.max(kind[1], looks?.getZ(i) ?? 0);
      }
    }
    return { water, mist };
  };
  const own = thrown(0), rival = thrown(2);
  for (const { mist } of [own, rival]) assert.ok(mist[1] > 0 && mist[0] < 1 && mist[1] < 0.35, `mist up to ${mist[0]} m, ${mist[1]}`);
  assert.ok(rival.water[0] < own.water[0] * 0.75 && rival.water[1] < own.water[1] * 0.85, `rival ${rival.water}, player ${own.water}`);
});

test('at walking pace a wheel on a soaked road throws mist, not single torn sheets that hang in the air like scraps, and the sheets come softly with speed', () => {
  const rainy = { ...soaked, wet: 1 }, torn = (speed: number): number => {
    const smoke = smokeOf(), froms = smoke.object.geometry.getAttribute('aFrom');
    for (let frame = 0; frame < 400; frame++) {
      smoke.update(1e-4, rainy);
      smoke.puff({ ...puffAt(0), vz: speed });
    }
    smoke.update(1e-4, rainy);
    const sheets = kindOf(smoke, 0);
    return sheets.filter((i) => froms.getZ(i) > 0.5).length / Math.max(sheets.length, 1);
  };
  assert.equal(torn(TYRE_SMOKE.soaked.sheets[0]), 0);
  assert.ok(torn(14) > 0.25 && torn(14) < 0.85, String(torn(14)));
  assert.ok(torn(SPEED) > 0.85);
});

test('the car throws its shadow through the smoke behind it by day, and smoke fades as a whole before it reaches the lens', () => {
  const { shade, nearFade } = TYRE_SMOKE, { vertexShader, fragmentShader } = smokeOf().object.material;
  assert.ok(shade.left > 0.05 && shade.left < 0.4 && shade.soft > 0.2 && shade.low.every((low, axis) => low < (shade.high[axis] ?? 0)));
  assert.ok(vertexShader.includes('vSunWay = mat3(own) * ') && !vertexShader.includes('sunLeft') && fragmentShader.includes('mix(sunLeft(vOwn.xyz, vSunWay), 1.0, uDark)'), 'worked out for every pixel, so no crease runs across a puff');
  assert.ok(nearFade.puff[0] > 0.5 && nearFade.puff[0] * (1 - nearFade.widest / 2) > 0.4 && nearFade.widest < 0.7, 'a puff still shows with the lens inside it');
  assert.ok(nearFade.puff[1] - nearFade.puff[0] > 0.75);
  assert.ok(vertexShader.includes(`clamp((away - veil * aPlace.w * ${glslNumber(nearFade.veil)} - ${glslNumber(nearFade.puff[0])}) * `) && vertexShader.includes('if (shown <= 0.0) {'));
  assert.ok(vertexShader.includes(`mix(min(aPlace.w, max(away, ${glslNumber(nearFade.puff[0])}) * ${glslNumber(nearFade.widest)}), aPlace.w, aFrom.z)`), 'a dry puff keeps its full width right before the lens');
  assert.ok(nearFade.haze.every((metres, i) => metres > (nearFade.player[i] ?? 0)) && fragmentShader.includes(`vec2 lens = mix(vec2(${nearFade.player.map(glslNumber).join(', ')}), vec2(${nearFade.haze.map(glslNumber).join(', ')}), max(vKind.x, `));
});

test('the full pictures of a slide are torn from birth on, the thin ones, the dust veil of plain driving and the mist over a wet road stay whole and clear the lens earlier', () => {
  const { ragged, nearFade, cells, soaked: { stays } } = TYRE_SMOKE, few: readonly number[] = cells.thin, born = (wetness: number, haze: boolean): { share: number; thin: boolean }[] => {
    const smoke = smokeOf(), frame = { ...soaked, wet: wetness }, [looks, froms] = ['aLook', 'aFrom'].map((name) => smoke.object.geometry.getAttribute(name));
    smoke.update(STEP, frame);
    for (let i = 0; i < 200; i++) smoke.puff({ ...puffAt(0), haze });
    smoke.update(STEP, frame);
    return drawn(smoke).filter((i) => (froms?.getW(i) ?? 1) < 1 && (froms?.getZ(i) ?? 1) < 0.5).map((i) => ({ share: looks?.getW(i) ?? 1, thin: few.includes(looks?.getX(i) ?? -1) }));
  };
  const torn = born(0, false);
  assert.ok(ragged > 0.05 && ragged < 0.3 && torn.length > 200 && torn.every(({ share, thin }) => Math.abs(share - (thin ? 0 : ragged)) < 1e-6));
  for (const whole of [born(0, true), born(1, false)]) assert.ok(whole.length > 5 && whole.every(({ share }) => share === 0), `${whole.length} puffs`);
  assert.ok(nearFade.veil >= 0.5 && smokeOf().object.material.vertexShader.includes(`veil = min(max(1.0 - abs(2.0 * abs(aFrom.w) - 1.0), 0.0) + aFrom.z * ${glslNumber(1 / stays)}, 1.0)`));
});

test('a burnout on the spot stays cheap: few small puffs, because none of them falls behind', () => {
  const { life, end } = dry, metres = (speed: number, size: number, lasts: number): number => rearSmoke(1, speed).rate * life[1] * lasts * (end[1] * size) ** 2;
  assert.ok(metres(0, spread.size, spread.life) < metres(SPEED, 1, 1) * 0.04);
  const smoke = smokeOf(), places = smoke.object.geometry.getAttribute('aPlace'), grown = (speed: number): number => {
    smoke.clear();
    smoke.puff({ ...puffAt(0), vz: speed });
    for (let time = 0; time < life[0] * older.life[0] * spread.life - STEP * 2; time += STEP) smoke.update(STEP, { ...rolling, vz: speed });
    return places.getW(smoke.shaded);
  };
  assert.ok(grown(0) < end[1] * spread.size && grown(SPEED) > end[0] * 0.7);
});

test('smoke is born small at the foot of the tyre and spares the wheels, the tail lamps, the nose, the bumper and the diffuser, never the air beside them', () => {
  const { spare: { boxes }, tail, contact } = TYRE_SMOKE, { start } = dry, { front, rear } = carHull('player');
  const spared = (x: number, y: number, z: number): boolean => boxes.some(({ low, high }) => [x, y, z].every((at, i) => at > (low[i] ?? 0) && at < (high[i] ?? 0)));
  assert.ok(start[1] * spread.start < 0.72 && contact[0] < start[0] && Math.abs(contact[1]) < 0.2);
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
  assert.deepEqual([froms.getX(smoke.shaded), froms.getY(smoke.shaded)], [3, 2]);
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

test('smoke lies over the shadow of its car and the marks on the road, and under the fire of the exhaust', () => {
  const { renderOrder } = smokeOf().object;
  assert.ok(renderOrder > 0 && renderOrder < FIRE.renderOrder && FIRE.renderOrder < EMBERS.renderOrder);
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

test('the tail lamps redden the smoke right behind them, and leave it grey where it rolls off the tyres', () => {
  const { tail, night: { key, air } } = TYRE_SMOKE, { rear } = carHull('player'), tyre = Math.hypot(0.93, tail.at[1] - 0.1, tail.at[2] + 1.33), reddens = (metres: number): number => {
    const held = (1 / (1 + (metres / tail.reach) ** 2)) ** 2 * tail.smoke, lit = (i: 0 | 1): number => air[i] + key[i] / 2 + tail.colour[i] * held;
    return lit(0) / lit(1);
  };
  assert.ok(smokeOf().object.material.fragmentShader.includes(`uGlow * vTail.w * mix(vTail.w * ${glslNumber(tail.smoke)}, ${glslNumber(TYRE_SMOKE.spray.tail)}, vKind.x)`));
  assert.ok(reddens(Math.abs(rear - tail.at[2]) + 0.25) > 1.3 && reddens(tyre) < 1.1, `${reddens(0.25)} ${reddens(tyre)}`);
});

test('smoke is drawn out along the way only while the car moves, and stays a long wisp as it grows older', () => {
  const smoke = smokeOf(), flows = smoke.object.geometry.getAttribute('aFlow'), length = (speed: number, frames: number): number => {
    smoke.clear();
    smoke.puff({ ...puffAt(0), vz: speed });
    for (let i = 0; i < frames; i++) smoke.update(STEP, { ...rolling, vz: speed });
    return Math.hypot(flows.getX(smoke.shaded), flows.getY(smoke.shaded), flows.getZ(smoke.shaded));
  };
  assert.equal(length(0, 1), 0);
  assert.ok(Math.abs(length(SPEED, 1) - dry.stretch[0]) < 1e-5);
  assert.ok(length(SPEED, 30) > dry.stretch[0] * 0.6 && length(SPEED, 30) < dry.stretch[0]);
});

test('every puff faces the eye and is drawn out only as far as it is seen from the side, so none is ever seen edge on as a line', () => {
  const { vertexShader } = smokeOf().object.material, eye = new THREE.Vector3(0, 1.3, -5.6), way = new THREE.Vector3(0, 0, 1);
  assert.ok(vertexShader.includes('vec2 drawn = (seen * flow).xy;') && vertexShader.includes('sight = centre - cameraPosition;') && vertexShader.includes('place = centre + (right * corner.x + over * corner.y) * size * 0.5;'));
  const seen = (x: number, z: number): number => new THREE.Vector3(x, 0.4, z).sub(eye).normalize().cross(way).length() * dry.stretch[0];
  assert.ok(seen(1, -1.5) < seen(1.2, -3) && seen(1.2, -3) < seen(1.4, -4.6) && seen(1.4, -4.6) > dry.stretch[0] * 0.8, 'short at the tyre, long beside the lens');
});

test('all puffs of a trail show the wisps of the one sheet that holds its way, so their layers agree along every line of sight and the threads run along the way', () => {
  const { billow: { along, aside, across, axis, slant } } = TYRE_SMOKE, { vertexShader, fragmentShader } = smokeOf().object.material, eye = new THREE.Vector3(0, 1.5, -5), ahead = new THREE.Vector3(0, 0, 1), runs = new THREE.Vector3(aside, 0, along), tyre = 1;
  const wispAt = (puff: THREE.Vector3, to: THREE.Vector3, side = 1): readonly [number, number] => {
    const off = puff.x - tyre * side, way = new THREE.Vector2(tyre * side - eye.x, axis - eye.y).normalize(), rises = new THREE.Vector3(-way.y, way.x, 0).multiplyScalar(across), seat = puff.clone().sub(eye), ray = to.clone().sub(eye), face = seat.clone().addScaledVector(ahead, -seat.dot(ahead)), sheet = ray.dot(face) / face.dot(face), reach = Math.max(sheet, slant);
    return [(sheet * (puff.z * along + off * aside - seat.dot(runs)) + ray.dot(runs)) / reach, (sheet * ((puff.y * way.x - off * way.y) * across - seat.dot(rises)) + ray.dot(rises)) / reach];
  };
  for (const [x, y, z] of [[0.9, 0.2, -1.6], [1.3, 0.5, -2.4], [0.7, 0, -3]] as const) {
    const to = new THREE.Vector3(x, y, z), [one, two, three] = [-1.5, -2.6, -3.4].map((back) => wispAt(new THREE.Vector3(1, 0.35, back), to));
    for (const other of [two, three]) other?.forEach((value, i) => assert.ok(Math.abs(value - (one?.[i] ?? NaN)) < 1e-9, `${value} ${one?.[i]}`));
  }
  for (const side of [-1, 1]) {
    const puff = new THREE.Vector3(side, 0.35, -2), [here, further, higher] = [puff, puff.clone().add(new THREE.Vector3(0, 0, 0.5)), puff.clone().add(new THREE.Vector3(0, 0.3, 0))].map((to) => wispAt(puff, to, side));
    assert.ok(Math.abs((further?.[1] ?? NaN) - (here?.[1] ?? NaN)) < 1e-9 && Math.abs((higher?.[1] ?? NaN) - (here?.[1] ?? NaN)) > 0.05, 'along the way a thread keeps its place in the picture, across it the next one follows, behind either tyre');
  }
  assert.ok(vertexShader.includes('sheet = dot(vRay, face) / max(dot(face, face), ') && vertexShader.includes('vLump = vec4(sheet * (aTrail.x + ') && fragmentShader.includes(`lies = vLump.xy / max(vKind.w, ${glslNumber(slant)})`));
});

test('smoke is torn from its edge inwards, least at the tyre and in long wisps further back, and the low sun shines through where it is thin', () => {
  const { billow: { full, tear, tears }, wear, through } = TYRE_SMOKE, bites = (rough: number, worn: number): number => worn + (full - rough) * tear * (tears.born + (1 - tears.born) * Math.min(worn * tears.opens, 1));
  assert.ok(bites(0.1, 0.4) > bites(0.9, 0.4) + 0.4 && bites(0.1, 0.4) > bites(0.1, 0.05) * 1.8 && wear[0] + wear[1] > 0.4);
  assert.ok(through.ahead > 3 && through.strength > 1 && through.strength < 2.5 && Math.exp(-0.1 * through.dims) > Math.exp(-0.9 * through.dims) * 5);
});

const area = (edges: readonly number[]): number => outlineCorners(edges).reduce((sum, [x, y], i, corners) => {
  const [toX, toY] = corners[(i + 1) % corners.length] ?? [x, y];
  return sum + (x * toY - toX * y) / 2;
}, 0);
const fitted = PUFF_OUTLINES.edges.map((edges) => area(edges) / area(FULL_OUTLINE));

const CHASE = { eye: 4.8, near: { dry: TYRE_SMOKE.nearFade.puff[0], wet: 1 }, widest: TYRE_SMOKE.nearFade.widest, before: 9.2 };

const slide = (frame: TyreSmokeFrame, seconds: number): { smoke: TyreSmoke; wets: number[]; drops: number; cover: number } => {
  const smoke = smokeOf(), { rate } = rearSmoke(1, SPEED), [places, froms, looks] = ['aPlace', 'aFrom', 'aLook'].map((name) => smoke.object.geometry.getAttribute(name));
  let debt = 0, gone = 0;
  smoke.puff(puffAt(0));
  smoke.update(STEP, frame);
  for (let time = STEP; time < seconds; time += STEP) {
    for (debt += rate * STEP; debt >= 1; debt--) smoke.puff(puffAt(SPEED * time));
    smoke.update(STEP, frame);
    gone = SPEED * time;
  }
  const all = drawn(smoke).map((i) => ({ size: places?.getW(i) ?? 0, wet: froms?.getZ(i) ?? 0, drop: froms?.getW(i) === 1 && (froms.getZ(i) > 0), crumb: froms?.getW(i) === 1 && froms.getZ(i) === 0, share: fitted[looks?.getX(i) ?? 0] ?? 1, away: CHASE.eye - gone + (places?.getZ(i) ?? 0) }));
  return { smoke, wets: all.filter((puff) => !puff.drop && !puff.crumb).map((puff) => puff.wet), drops: all.filter((puff) => puff.drop).length, cover: all.reduce((sum, { size, away, wet, share }) => sum + (away > (wet > 0.5 ? CHASE.near.wet : CHASE.near.dry) ? share * (wet > 0.5 ? size / away : Math.min(size / away, CHASE.widest)) ** 2 : 0), 0) };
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
  for (const i of drawn(smoke)) if (froms.getW(i) === 1) {
    seen++;
    assert.ok(places.getW(i) <= drop.wide[1] && places.getY(i) > start * 0.65, `drop ${i} at ${places.getY(i)} m`);
  }
  assert.ok(seen > 5);
});

test('the smoke thickens and thins as it leaves the tyre, never all at once', () => {
  const shares = Array.from({ length: 240 }, (_, i) => gustAt(i * STEP));
  assert.ok(Math.min(...shares) > 0.25 && Math.max(...shares) < 1.75 && Math.max(...shares) - Math.min(...shares) > 0.5);
  shares.forEach((share, i) => assert.ok(i === 0 || Math.abs(share - (shares[i - 1] ?? 0)) < 0.4));
});

test('seen from behind the car a long slide covers far less of the picture than the first smoke of this game did, dry or wet', () => {
  const runs = Array.from({ length: 12 }, () => 1), mean = (frame: TyreSmokeFrame): number => runs.reduce((sum) => sum + slide(frame, 0.9).cover, 0) / runs.length, dusty = mean(rolling), rainy = mean(soaked);
  assert.ok(dusty < CHASE.before * 0.83 && rainy < CHASE.before * 0.4, `${dusty} dry, ${rainy} wet`);
});

test('tyre smoke uses single-pass blending, stays visible before wake, and hides when empty after wake', () => {
  const scene = new THREE.Scene(), smoke = smokeOf();
  assert.equal(smoke.object.material.forceSinglePass, true);
  scene.userData[STAGE_AWAKE] = false;
  scene.add(smoke.object);
  smoke.update(STEP, rolling);
  assert.equal(smoke.object.visible, true);

  scene.userData[STAGE_AWAKE] = true;
  smoke.update(STEP, rolling);
  assert.equal(smoke.object.visible, false);

  smoke.puff(puffAt(0));
  smoke.update(STEP, rolling);
  assert.equal(smoke.object.visible, true);

  smoke.clear();
  assert.equal(smoke.object.visible, false);
});
