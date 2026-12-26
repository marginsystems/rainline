import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createWarmUp, WARM_UP } from './warm-up.ts';

const turn = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve); });
const settle = async (turns = 40): Promise<void> => { for (let i = 0; i < turns; i++) await turn(); };
const part = (name: string, material: THREE.Material = new THREE.MeshStandardMaterial()): THREE.Mesh => Object.assign(new THREE.Mesh(new THREE.BufferGeometry(), material), { name });

function world() {
  const root = new THREE.Group(), day = new THREE.Group(), night = new THREE.Group(), road = part('road'), body = part('body'), lens = part('lens');
  lens.visible = night.visible = false;
  body.add(lens);
  day.add(road, body, new THREE.PointLight());
  root.add(day, night);
  return { root, night, road, body, lens };
}

function watch(restMs = 20) {
  const compiled: string[][] = [], primed: string[][] = [], shares: number[] = [], pauses: number[] = [], state = { clock: 0, resting: 0, held: false };
  let letGo: (() => void)[] = [];
  const warmUp = createWarmUp({
    compile(selection) {
      const names: string[] = [];
      selection.traverse((object) => names.push(object.name));
      compiled.push(names);
      return Promise.resolve();
    },
    prime(parts) { primed.push(parts.map(({ name }) => name)); },
    rest() {
      state.clock += restMs;
      state.resting++;
      return state.held ? new Promise<void>((resolve) => letGo.push(resolve)) : Promise.resolve();
    },
    report(share) { shares.push(share); },
    now: () => state.clock,
    pause(ms) { pauses.push(ms); return Promise.resolve(); },
  });
  return { warmUp, compiled, primed, shares, pauses, state, letGo: () => { for (const go of letGo) go(); letGo = []; } };
}

test('what is on screen is compiled at once, but drawn only when the camera has its place', async () => {
  const { root, night } = world(), { warmUp, compiled, primed } = watch();
  night.add(part('tower'));
  let done = false;
  void warmUp.prepare(root).then(() => { done = true; });
  await settle();
  assert.deepEqual([compiled, primed, done], [[['road', 'body']], [], false]);
  warmUp.open();
  await settle();
  assert.deepEqual([compiled.length, primed, done], [1, [['road', 'body']], true]);
});

test('a part stays out of the picture until all that came with it is ready', async () => {
  const { root, road, body, lens } = world(), { warmUp, state, letGo } = watch();
  state.held = true;
  warmUp.open();
  const ready = warmUp.prepare(root);
  await settle();
  assert.deepEqual([road, body, lens].map(({ layers }) => layers.mask), [0, 0, 0]);
  letGo();
  await ready;
  assert.deepEqual([road, body, lens].map(({ layers }) => layers.mask), [1, 1, 0]);
});

test('the next step waits until the graphics card has done the one before', async () => {
  const root = new THREE.Group(), { warmUp, primed, state, letGo } = watch(WARM_UP.slowMs + 1);
  root.add(...Array.from({ length: WARM_UP.materials * 3 }, (_, i) => part(`wall ${i}`)));
  state.held = true;
  warmUp.open();
  void warmUp.prepare(root);
  await settle();
  assert.equal(primed.length, 1);
  letGo();
  await settle();
  assert.equal(primed.length, 2);
});

test('steps grow while the graphics card is quick', async () => {
  const root = new THREE.Group(), { warmUp, primed } = watch(1);
  root.add(...Array.from({ length: WARM_UP.materials * 7 }, (_, i) => part(`wall ${i}`)));
  const ready = warmUp.prepare(root);
  await settle();
  warmUp.open();
  await ready;
  assert.deepEqual(primed.map(({ length }) => length / WARM_UP.materials), [1, 2, 4]);
});

test('hidden parts follow one material at a time once the game is on screen, with a pause after each', async () => {
  const { root, night, lens } = world(), { warmUp, compiled, pauses } = watch(), shared = new THREE.MeshStandardMaterial();
  night.add(part('tower', shared), part('shop'), part('bridge', shared));
  warmUp.open();
  await warmUp.prepare(root);
  await settle();
  assert.equal(compiled.length, 1);
  assert.equal(warmUp.busy, true);
  warmUp.wake();
  await settle();
  assert.deepEqual(compiled.slice(1), [['lens'], ['tower', 'bridge'], ['shop']]);
  assert.deepEqual([pauses, lens.layers.mask, warmUp.busy], [[WARM_UP.quietMs, WARM_UP.quietMs, WARM_UP.quietMs], 1, false]);
});

test('what loads during the race comes before the hidden parts, one material at a time, and shows up as a whole', async () => {
  const { root, night } = world(), { warmUp, compiled, primed, pauses } = watch(1), ruin = new THREE.Group(), arch = part('arch'), rubble = part('rubble');
  ruin.add(arch, rubble);
  night.add(part('tower'));
  warmUp.open();
  await warmUp.prepare(root);
  root.add(ruin);
  warmUp.wake();
  let whole = false;
  void warmUp.settleIn(ruin).then(() => { whole = arch.layers.mask === 1 && rubble.layers.mask === 1; });
  await settle();
  assert.deepEqual(compiled.slice(1), [['lens'], ['arch'], ['rubble'], ['tower']]);
  assert.deepEqual(primed.slice(1).map(({ length }) => length), [1, 1, 1, 1]);
  assert.deepEqual([whole, pauses.length], [true, 4]);
});

test('a newly selected race grid goes ahead of scenery without reopening boot progress', async () => {
  const { warmUp, compiled, pauses, shares } = watch(), coast = new THREE.Group(), grid = new THREE.Group();
  coast.add(part('pier'), part('boat'));
  const cars = Array.from({ length: WARM_UP.materials * WARM_UP.atOnce }, (_, index) => part(`car panel ${index}`));
  grid.add(...cars);
  warmUp.open();
  warmUp.wake();
  const scenery = warmUp.settleIn(coast);
  await warmUp.settleIn(grid, 'grid');
  assert.ok(grid.children.every(({ layers }) => layers.mask === 1));
  await scenery;
  await settle();
  assert.deepEqual(compiled, [['pier'], cars.map(({ name }) => name), ['boat']]);
  assert.deepEqual([pauses.length, shares.length], [2, 0]);
});

test('a hidden part that comes on screen meanwhile is not left for later', async () => {
  const { root, night, lens } = world(), { warmUp, compiled } = watch(), tower = part('tower');
  night.add(tower);
  warmUp.open();
  await warmUp.prepare(root);
  lens.visible = true;
  await warmUp.prepare(root);
  assert.deepEqual([compiled.at(-1), lens.layers.mask, tower.layers.mask], [['lens'], 1, 0]);
});

test('a hidden part that comes on screen during the race is drawn at once, prepared or not', async () => {
  const { root, night, lens } = world(), { warmUp, compiled } = watch(), tower = part('tower'), shop = part('shop');
  night.add(tower, shop);
  warmUp.open();
  await warmUp.prepare(root);
  warmUp.catchUp();
  assert.deepEqual([tower, shop, lens].map(({ layers }) => layers.mask), [0, 0, 0]);
  shop.visible = false;
  night.visible = true;
  warmUp.catchUp();
  assert.deepEqual([tower, shop, lens].map(({ layers }) => layers.mask), [1, 0, 0]);
  warmUp.wake();
  await settle();
  assert.deepEqual(compiled.slice(1), [['lens'], ['shop']]);
});

test('preparing waits for everything asked for before, and a part is never prepared twice', async () => {
  const { root } = world(), rivals = new THREE.Group(), { warmUp, compiled } = watch();
  rivals.add(part('red car'));
  void warmUp.settleIn(rivals);
  const ready = warmUp.prepare(root);
  let done = false;
  void ready.then(() => { done = true; });
  await settle();
  assert.equal(done, false);
  warmUp.open();
  await ready;
  await warmUp.prepare(root);
  assert.deepEqual(compiled, [['red car'], ['road', 'body']]);
});

test('the share of the work done never passes one and reaches it for a large world', async () => {
  const root = new THREE.Group(), { warmUp, shares } = watch();
  root.add(...Array.from({ length: WARM_UP.materials * WARM_UP.expectedSteps }, (_, i) => part(`wall ${i}`)));
  warmUp.open();
  const ready = warmUp.prepare(root);
  await ready;
  assert.equal(shares.at(-1), 1);
  assert.ok(shares.every((share, i) => share <= 1 && share > (shares[i - 1] ?? 0)));
});

test('a part that fails to compile or to draw does not stop the ones after it', async (context) => {
  const error = context.mock.method(console, 'error', () => undefined), root = new THREE.Group(), primed: string[] = [];
  root.add(...Array.from({ length: WARM_UP.materials * 3 }, (_, i) => part(`wall ${i}`)));
  let asked = 0;
  const warmUp = createWarmUp({
    compile: () => (++asked === 1 ? Promise.reject(new Error('no link')) : Promise.resolve()),
    prime(parts) {
      primed.push(...parts.map(({ name }) => name));
      if (primed.length === WARM_UP.materials) throw new Error('no draw');
    },
    rest: () => Promise.resolve(),
    now: () => 0,
  });
  warmUp.open();
  await warmUp.prepare(root);
  assert.equal(primed.length, WARM_UP.materials * 3);
  assert.equal(error.mock.callCount(), 2);
  assert.ok(root.children.every(({ layers }) => layers.mask === 1));
});
