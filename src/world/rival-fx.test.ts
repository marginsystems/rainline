import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mod } from '../../sim/math.ts';
import { MIRAGE_COAST, STATION } from '../../sim/mirage/course.ts';
import { hurt } from '../../sim/mirage/rival-harm.ts';
import type { RoadHit } from '../../sim/mirage/road-contacts.ts';
import { createRivals } from '../../sim/mirage/rivals.ts';
import { tunnelShelter } from '../../sim/mirage/world.ts';
import { buildTrack } from '../../sim/track.ts';
import type { ParticleSpawn } from '../fx/particles.ts';
import { TYRE_SMOKE, type TyrePuff } from '../fx/tyre-smoke.ts';
import { SPRAY } from '../fx/water-spray.ts';
import { createRivalFx, RIVAL_FX, wheelSlides, type RivalPools } from './rival-fx.ts';
import { createRivalVoices } from './rival-voices.ts';

const track = buildTrack(MIRAGE_COAST), FRAME = 1 / 60, HIT: RoadHit = { rival: null, other: null, vehicle: null, player: false, rail: true, x: 0, z: 0, ground: 3, nx: 1, nz: 0, vx: 0, vz: 40, force: 8, sliding: 30 };

interface Counted {
  readonly pool: RivalPools['smoke'];
  readonly heights: number[];
  readonly floors: (number | undefined)[];
}

function counted(): Counted {
  const heights: number[] = [], floors: (number | undefined)[] = [];
  return { heights, floors, pool: { spawn: ({ y, floor }) => { heights.push(y); floors.push(floor); }, update: () => undefined, clear: () => undefined } };
}

function stage() {
  const field = createRivals(track), smoke = counted(), sparks = counted(), voices = createRivalVoices(), marked = new Set<number>(), lifted = new Set<number>();
  const skids = { mark: (wheel: number) => { marked.add(wheel); }, lift: (wheel: number) => { lifted.add(wheel); } };
  field.reset(300, 45);
  return { field, smoke, sparks, voices, marked, lifted, skids, fx: createRivalFx({ smoke: smoke.pool, sparks: sparks.pool }, voices) };
}

test('rivals that drive leave no smoke and no marks, and only their engines sound', () => {
  const { field, smoke, sparks, voices, marked, lifted, skids, fx } = stage();
  for (let i = 0; i < 60; i++) fx.update(field.rivals, { track, skids, dt: FRAME });
  assert.deepEqual([smoke.heights.length, sparks.heights.length, marked.size, lifted.size], [0, 0, 0, 12]);
  assert.ok(voices.skids.every(({ loud }) => loud === 0) && voices.engines.every(({ loud }) => loud > 0.05));
  fx.update(field.rivals, { track, skids, dt: 0 });
  assert.ok(voices.engines.every(({ loud }) => loud === 0));
});

test('the spray of a rival names the car that threw it and follows its body', () => {
  const field = createRivals(track), cars = new Set<number | undefined>(), followed: number[] = [], bodies = field.rivals.map(() => ({ matrix: new THREE.Matrix4() })), skids = { mark: () => undefined, lift: () => undefined };
  const smoke = { spawn: ({ car }: ParticleSpawn) => { cars.add(car); }, update: () => undefined, clear: () => undefined, follow: (car: number, root: THREE.Matrix4) => { if (bodies[car]?.matrix === root) followed.push(car); } }, fx = createRivalFx({ smoke, sparks: counted().pool }, createRivalVoices());
  field.reset(900, 50);
  for (let i = 0; i < 30; i++) fx.update(field.rivals, { track, skids, dt: FRAME, wet: 0.5, bodies });
  assert.deepEqual([...cars].sort(), field.rivals.map(({ seat }) => seat));
  assert.deepEqual([...new Set(followed)], [0, 1, 2]);
});

test('the splash of a rival that falls into the water names that rival, so it is kept off its own body', () => {
  const field = createRivals(track), thrown: ParticleSpawn[] = [], skids = { mark: () => undefined, lift: () => undefined }, fx = createRivalFx({ smoke: { spawn: (puff: ParticleSpawn) => { thrown.push(puff); }, update: () => undefined, clear: () => undefined }, sparks: counted().pool }, createRivalVoices()), rules = RIVAL_FX.splash;
  field.reset(300, 45);
  for (const rival of field.rivals) {
    thrown.length = 0;
    rival.height = rules.level - 1;
    fx.update(field.rivals, { track, skids, dt: FRAME });
    const splash = thrown.filter(({ y }) => y === rules.level);
    assert.deepEqual([splash.length, new Set(splash.map(({ car }) => car))], [rules.count, new Set([rival.seat])]);
  }
});

test('rivals on the soaked night road throw water up behind their own rear wheels, in the tunnel and on a dry road none', () => {
  const { field, smoke, skids, fx } = stage(), night = 900, tunnel = (STATION.tunnelFrom + STATION.tunnelTo) / 2 - 20;
  field.reset(night, 50);
  for (let i = 0; i < 60; i++) fx.update(field.rivals, { track, skids, dt: FRAME, wet: 0.5 });
  const heights = field.rivals.map(({ height }) => height + SPRAY.height);
  assert.ok(smoke.heights.length > 60 && smoke.heights.every((y) => heights.some((height) => Math.abs(height - y) < 1e-9)), `${smoke.heights.length}`);
  const wet = smoke.heights.length;
  for (let i = 0; i < 60; i++) fx.update(field.rivals, { track, skids, dt: FRAME, wet: 0 });
  assert.equal(smoke.heights.length, wet);
  field.reset(tunnel, 50);
  for (const rival of field.rivals) assert.equal(tunnelShelter(mod(rival.distance, track.length)), 1);
  for (let i = 0; i < 60; i++) fx.update(field.rivals, { track, skids, dt: FRAME, wet: 0.5 });
  assert.ok(smoke.heights.length - wet <= 3, `${smoke.heights.length - wet}`);
});

test('a rival that spins smokes, paints black marks with its own wheels and squeals, until the game is paused', () => {
  const { field, smoke, voices, marked, skids, fx } = stage(), [rival] = field.rivals, rider = { distance: 260, lateral: 4, speed: 45 };
  assert.ok(rival);
  field.letLoose(rival, 1.4, true);
  rival.body.turn += 2.6;
  let loudest = 0, loud = 0, jump = 0;
  for (let i = 0; i < 60; i++) {
    field.step(rider, null, FRAME / 2);
    field.step(rider, null, FRAME / 2);
    fx.update(field.rivals, { track, skids, dt: FRAME });
    const now = voices.skids[0]?.loud ?? 0;
    jump = Math.max(jump, Math.abs(now - loud));
    loud = now;
    loudest = Math.max(loudest, now);
  }
  assert.ok(smoke.heights.length > 25, `${smoke.heights.length}`);
  assert.deepEqual([...marked].sort((a, b) => a - b), [4, 5, 6, 7]);
  assert.ok(loudest > 0.5 && jump < 0.4, `${loudest} ${jump}`);
  assert.ok(wheelSlides(rival).some(({ slide }) => slide > 3));
  const wide = wheelSlides(rival, [[-1.2, 1.4], [1.2, 1.4], [-1.2, -1.4], [1.2, -1.4]]), [left, right] = wide;
  assert.ok(wide.length === 4 && left && right && Math.abs(Math.hypot(left.x - right.x, left.z - right.z) - 2.4) < 1e-9);
  assert.ok((voices.skids[1]?.loud ?? 1) === 0);
  fx.update(field.rivals, { track, skids, dt: 0 });
  assert.equal(voices.skids[0]?.loud, 0);
});

test('a rival that spins on road that will not stay leaves no marks behind', () => {
  const { field, marked, lifted, skids, fx } = stage(), [rival] = field.rivals, rider = { distance: 260, lateral: 4, speed: 45 }, { relief } = track;
  assert.ok(rival && relief);
  const passing = { ...track, relief: { ...relief, passing: () => true } };
  field.letLoose(rival, 1.4, true);
  rival.body.turn += 2.6;
  for (let i = 0; i < 60; i++) {
    field.step(rider, null, FRAME / 2);
    field.step(rider, null, FRAME / 2);
    fx.update(field.rivals, { track: passing, skids, dt: FRAME });
  }
  assert.ok(marked.size === 0 && lifted.size > 0);
});

test('a rival that spins throws the thick smoke of the player from the foot of its own wheels', () => {
  const { field, smoke, skids, fx } = stage(), [rival] = field.rivals, rider = { distance: 260, lateral: 4, speed: 45 }, puffs: TyrePuff[] = [], followed = new Set<number>(), bodies = field.rivals.map(() => ({ matrix: new THREE.Matrix4() }));
  assert.ok(rival);
  field.letLoose(rival, 1.4, true);
  rival.body.turn += 2.6;
  for (let i = 0; i < 60; i++) {
    field.step(rider, null, FRAME / 2);
    field.step(rider, null, FRAME / 2);
    const before = puffs.length, wheels = wheelSlides(rival);
    fx.update(field.rivals, { track, skids, dt: FRAME, bodies, tyres: { ready: true, puff: (from) => { puffs.push(from); }, follow: (car, root) => { if (bodies[car - 1]?.matrix === root) followed.add(car); } } });
    for (const { x, y, z, ground, thick, late, car } of puffs.slice(before)) {
      assert.ok(wheels.some((wheel) => Math.hypot(wheel.x - x, wheel.z - z) < 1.2), `${x} ${z}`);
      assert.ok(Math.abs(y - ground - TYRE_SMOKE.contact[0]) < 1e-9 && thick > 0 && thick <= 1);
      assert.ok(late >= 0 && late <= FRAME && car === rival.seat + 1);
    }
  }
  assert.ok(puffs.length > 30 && puffs.length <= TYRE_SMOKE.rate * RIVAL_FX.smoke.thickShare + 1, `${puffs.length}`);
  assert.equal(smoke.heights.length, 0);
  assert.deepEqual([...followed], [1, 2, 3]);
});

test('a hit throws sparks at the point of contact by its force, and is heard once', () => {
  const { sparks, voices, fx } = stage();
  fx.hit({ ...HIT, force: 2 });
  const few = sparks.heights.length;
  assert.equal(voices.light.takes, 1);
  fx.hit({ ...HIT, force: 12 });
  assert.equal(voices.heavy.takes, 0);
  assert.ok(few > 3 && sparks.heights.length - few > few * 2, `${few} ${sparks.heights.length}`);
  assert.ok(sparks.heights.every((y) => y > HIT.ground && y < HIT.ground + 1));
  assert.ok(sparks.floors.every((floor) => floor === HIT.ground));
});

test('a hit by the player leaves the sound to the player, a weak scrape only drops a few sparks', () => {
  const { sparks, voices, fx } = stage();
  fx.hit({ ...HIT, player: true });
  assert.ok([voices.light, voices.medium, voices.heavy].every(({ takes }) => takes === 0));
  const before = sparks.heights.length;
  for (let i = 0; i < 5; i++) fx.hit({ ...HIT, force: 0.1 });
  assert.equal(sparks.heights.length - before, 2);
});

test('a badly damaged rival steams, and a hanging bumper drags sparks behind it', () => {
  const { field, smoke, sparks, skids, fx } = stage(), [rival] = field.rivals;
  assert.ok(rival);
  for (let i = 0; i < 4; i++) hurt(rival.harm, rival.body.hull, { x: 0.75, z: -1.9, nx: -0.5, nz: 0.85, force: 12, sliding: 0 });
  field.step({ distance: 260, lateral: 4, speed: 45 }, null, FRAME);
  for (let i = 0; i < 60; i++) fx.update(field.rivals, { track, skids, dt: FRAME });
  assert.ok(smoke.heights.length > 5 && smoke.heights.length <= RIVAL_FX.steam.rate + 1, `${smoke.heights.length}`);
  assert.ok(sparks.heights.length > 10, `${sparks.heights.length}`);
});

test('sparks of a rival on the bridge and of one on the road keep the floor they fell on', () => {
  const { field, sparks, skids, fx } = stage(), [low, high] = field.rivals;
  assert.ok(low && high);
  for (const { harm, body } of [low, high]) for (let i = 0; i < 4; i++) hurt(harm, body.hull, { x: 0.75, z: -1.9, nx: -0.5, nz: 0.85, force: 12, sliding: 0 });
  field.step({ distance: 260, lateral: 4, speed: 45 }, null, FRAME);
  low.height = 2;
  high.height = 30;
  for (let i = 0; i < 30; i++) fx.update(field.rivals, { track, skids, dt: FRAME });
  fx.hit(HIT);
  assert.deepEqual([...new Set(sparks.floors)].sort((a, b) => (a ?? 0) - (b ?? 0)), [2, HIT.ground, 30]);
  sparks.heights.forEach((y, i) => assert.ok(y > (sparks.floors[i] ?? Infinity) && y < (sparks.floors[i] ?? 0) + 1));
});
