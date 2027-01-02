import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HUMP } from '../../sim/mirage/hump.ts';
import { VOYAGE } from '../../sim/mirage/voyage.ts';
import { ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { openScene } from '../hud/boot-flow.ts';
import { createWarmUp } from '../render/warm-up.ts';
import { addToGrid, createRoadRace, firstRun, firstTraffic, fitOnce, prepareVoyage, ROAD_RACE, sailsOn, seenLateral, showRivalParticles, sprayOn } from './road-race.ts';
import type { CourseDrive } from '../../sim/mirage/course-drive.ts';
import type { ActiveVenue } from '../venue-session.ts';

test('the menu opens with the choice of run only where rivals race, and never while filming', () => {
  assert.deepEqual([firstRun(ROAD_RACE.venue, false), firstRun(ROAD_RACE.venue, true), firstRun('city', false)], ['race', null, null]);
});

test('only a touch device throws fewer drops, every other screen gets all of them', () => {
  assert.deepEqual([sprayOn({ touch: false }), sprayOn({ touch: true })], [1, 0.5]);
});

test('from the grid the first car of the traffic stands behind the hill, further round the lap nothing changes', () => {
  for (const staged of [false, true]) assert.equal(firstTraffic(-13, staged) - 13, HUMP.to);
  assert.deepEqual([firstTraffic(1010, false), firstTraffic(1010, true)], [ROAD_TRAFFIC.firstSpawn, ROAD_TRAFFIC.stagedSpawn]);
});

test('opening prepares the placed cars and leaves hidden parts and spray for later', async () => {
  const primed: THREE.Object3D[] = [], scene = new THREE.Scene();
  const warm = createWarmUp({
    compile: async () => undefined,
    prime(parts) { primed.push(...parts); },
    rest: async () => undefined,
  });
  const stage = { scene, awake: false, settleIn: () => assert.fail('the opening already prepares the scene') };
  const spray = new THREE.Mesh(), effects = new THREE.Group().add(spray);
  const car = new THREE.Mesh(), folded = new THREE.Mesh(), grid = new THREE.Group().add(car, folded);
  effects.visible = false;
  await addToGrid(stage, effects);
  await openScene({
    place() { if (grid.parent === scene) folded.visible = false; },
    prepare: () => warm.prepare(scene),
    async arrived() {
      warm.open();
      await addToGrid(stage, grid);
    },
    passes: async () => undefined,
    async draw() {
      assert.deepEqual(primed, [car]);
      assert.deepEqual([car, folded, spray].map((part) => part.layers.mask), [1, 0, 0]);
    },
  });
  effects.visible = folded.visible = true;
  warm.catchUp();
  await new Promise((resolve) => { setImmediate(resolve); });
  warm.catchUp();
  assert.deepEqual([folded.layers.mask, spray.layers.mask], [1, 1]);
});

test('switching to a race after opening waits for the whole grid at grid priority', async () => {
  const scene = new THREE.Scene(), grid = new THREE.Group();
  let release = (): void => undefined, ready = false;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const loading = addToGrid({
    scene, awake: true,
    settleIn(group, priority) {
      assert.equal(group, grid);
      assert.equal(group.parent, scene);
      assert.equal(priority, 'grid');
      return pending;
    },
  }, grid).then(() => { ready = true; });
  await Promise.resolve();
  assert.equal(ready, false);
  release();
  await loading;
  assert.equal(ready, true);
});

test('empty rival smoke and sparks stay out of the opening and appear on their first live frame', () => {
  const smoke = new THREE.Mesh(new THREE.InstancedBufferGeometry()), sparks = new THREE.Mesh(new THREE.InstancedBufferGeometry());
  const overlays = [smoke, sparks];
  smoke.geometry.instanceCount = sparks.geometry.instanceCount = 0;
  showRivalParticles({ overlays });
  assert.deepEqual(overlays.map(({ visible }) => visible), [false, false]);
  smoke.geometry.instanceCount = 1;
  showRivalParticles({ overlays });
  assert.deepEqual(overlays.map(({ visible }) => visible), [true, false]);
  smoke.geometry.instanceCount = 0;
  sparks.geometry.instanceCount = 1;
  showRivalParticles({ overlays });
  assert.deepEqual(overlays.map(({ visible }) => visible), [false, true]);
});

test('the rivals pay no heed to a car inside the earth and make room before it lands', () => {
  const at = (v: number): number => seenLateral(VOYAGE.dives + v, 1.5);
  assert.deepEqual([seenLateral(null, 1.5), at(900), at(VOYAGE.metres - ROAD_RACE.homecoming - 1), at(VOYAGE.metres - ROAD_RACE.homecoming + 1)], [1.5, ROAD_RACE.awayLateral, ROAD_RACE.awayLateral, 1.5]);
});

test('the boat trails a wake until it is under water, and the plane its flame once it is home', () => {
  assert.deepEqual([null, VOYAGE.dives + 10, VOYAGE.dives + 200, VOYAGE.dives + 2000, VOYAGE.dives + 4800].map(sailsOn), [true, true, false, false, true]);
});

test('the countdown waits for both the vehicle kit and the last landscape, even when the first request failed', async (t) => {
  t.mock.method(console, 'error', () => {});
  let attempts = 0, ready = false, start = false;
  const kit = fitOnce(async () => { if (++attempts === 1) throw new Error('try again'); });
  let release = (): void => {};
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const wait = prepareVoyage(async () => {
    await Promise.all([kit.fit(), kit.fit()]);
    await pending;
    ready = true;
  }, () => kit.fitted && ready).then((opened) => { start = opened; });
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.equal(attempts, 1);
  assert.equal(start, false);
  release();
  await wait;
  assert.equal(attempts, 2);
  assert.equal(start, true);
  await kit.fit();
  assert.equal(attempts, 2);
});

test('unavailable voyage assets leave the ordinary crossing playable after a finite retry budget', async () => {
  let attempts = 0;
  assert.equal(await prepareVoyage(async () => { attempts++; }, () => false), false);
  assert.equal(attempts, ROAD_RACE.tripAttempts);
});

test('the trip opens once its kit is on the car and stays shut when the kit could not be fitted', async (t) => {
  const told = t.mock.method(console, 'error', () => {}), kits = [fitOnce(() => Promise.resolve()), fitOnce(() => undefined), fitOnce(() => Promise.reject(new Error('no kit')))];
  assert.deepEqual(kits.map(({ fitted }) => fitted), [false, false, false]);
  await Promise.all(kits.map(({ fit }) => fit()));
  assert.deepEqual(kits.map(({ fitted }) => fitted), [true, true, false]);
  assert.equal(told.mock.callCount(), 1);
});

function mirageHarness(options: { readonly capture: boolean; readonly search: string; readonly way: 'bridge' | 'sky' | 'voyage'; readonly voyageSucceeds?: boolean }) {
  let showFirst = (): void => undefined, goCalm = (): void => undefined, voyageLoads = 0, kitFits = 0, voyageReady = false;
  const firstPicture = new Promise<void>((resolve) => { showFirst = resolve; }), calm = new Promise<void>((resolve) => { goCalm = resolve; });
  const toasts: (readonly [string, string | undefined])[] = [];
  const track = { length: 2400, spacing: 2, samples: [{ x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0, s: 0, curvature: 0 }] };
  const drive = {
    way: { name: options.way },
    voyage: null,
    ways: null,
    circuit: track,
    ride: { craft: null, sunk: 0, grounded: true, bodyY: 0 },
    prime: () => ({ path: {} }),
    plan: () => undefined,
  } as unknown as CourseDrive;
  const active = {
    info: { id: ROAD_RACE.venue },
    track,
    carVisual: {
      root: new THREE.Object3D(),
      fitVoyage: async () => { kitFits++; },
    },
    venue: {
      voyage: {
        get ready() { return voyageReady; },
        get away() { return false; },
        async load() {
          voyageLoads++;
          if (options.voyageSucceeds !== false) voyageReady = true;
        },
      },
    },
  } as unknown as ActiveVenue;
  const race = createRoadRace({
    stage: {
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      awake: false,
      firstPicture,
      calm,
      settleIn: async () => undefined,
      hideFromAo: () => undefined,
      setMovers: () => undefined,
      arrange: () => undefined,
    },
    hud: {
      toast: (text, tone) => { toasts.push([text, tone]); },
      setRun: () => undefined,
      onRun: () => undefined,
      behindVeil: (run) => run(),
      setLoading: () => undefined,
    },
    capture: options.capture,
    search: options.search,
    drive: () => drive,
    paint: () => 'red',
    bank: () => undefined,
    passed: () => undefined,
  });
  race.mount(active);
  return { race, showFirst, goCalm, toasts, counts: () => ({ voyageLoads, kitFits, voyageReady }) };
}

test('a grid start does not block ready on voyage realms, loads them after firstPicture and calm, and toasts once on failure', async () => {
  const ok = mirageHarness({ capture: false, search: '?traffic=0&rivals=0', way: 'bridge' });
  await ok.race.ready();
  assert.deepEqual(ok.counts(), { voyageLoads: 0, kitFits: 0, voyageReady: false });
  ok.showFirst();
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.deepEqual(ok.counts(), { voyageLoads: 0, kitFits: 0, voyageReady: false });
  ok.goCalm();
  await new Promise((resolve) => { setImmediate(resolve); });
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.deepEqual(ok.counts(), { voyageLoads: 1, kitFits: 1, voyageReady: true });
  assert.deepEqual(ok.toasts, []);

  const broken = mirageHarness({ capture: false, search: '?traffic=0&rivals=0', way: 'bridge', voyageSucceeds: false });
  await broken.race.ready();
  broken.showFirst();
  broken.goCalm();
  for (let i = 0; i < 10; i++) await new Promise((resolve) => { setImmediate(resolve); });
  assert.equal(broken.counts().voyageLoads, ROAD_RACE.tripAttempts);
  assert.deepEqual(broken.toasts, [['World trip unavailable. Short crossing open.', 'bad']]);
});

test('off-grid capture on sky or voyage still blocks ready without waiting for calm, while bridge capture stays unblocked', async () => {
  for (const way of ['sky', 'voyage'] as const) {
    const offGrid = mirageHarness({ capture: true, search: `?capture=cruise&at=1500&route=${way}`, way });
    await offGrid.race.ready();
    assert.deepEqual(offGrid.counts(), { voyageLoads: 1, kitFits: 1, voyageReady: true });
  }
  const bridge = mirageHarness({ capture: true, search: '?capture=cruise&at=1500', way: 'bridge' });
  await bridge.race.ready();
  assert.deepEqual(bridge.counts(), { voyageLoads: 0, kitFits: 0, voyageReady: false });
});
