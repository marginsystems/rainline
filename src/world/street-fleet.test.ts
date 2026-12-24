import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { VEHICLE_MODELS } from '../../sim/traffic-shapes.ts';
import { ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { readModel } from '../render/models.ts';
import { lensLine, openStreetCar, STREET_CAR, type StreetCar } from './street-car.ts';
import { blinkAt, createStreetFleet, isNear, meltAt, spun, STREET_FLEET, turnWith } from './street-fleet.ts';
import { TRAFFIC_LAMPS, type TrafficModelName } from './traffic-lamps.ts';
import { roadModels, TRAFFIC_LOOK } from './traffic-view.ts';

const STREET = ['corte', 'corte-estate', 'lido', 'lido-cross'] as const satisfies readonly TrafficModelName[];
const LIMIT = { bytes: 1.6e6, near: 35000, far: 5200 } as const;
const fileOf = (name: string): Uint8Array => new Uint8Array(readFileSync(`public/${TRAFFIC_LOOK.directory}/${name}.glb`));

async function sceneOf(name: string): Promise<THREE.Object3D> {
  return (await readModel(fileOf(name).buffer as ArrayBuffer, '')).scene;
}

async function opened(name: string): Promise<StreetCar> {
  const car = openStreetCar(await sceneOf(name));
  assert.ok(car, name);
  return car;
}

const trianglesOf = (car: StreetCar, names: readonly (typeof STREET_CAR.parts)[number][]): number => names.reduce((sum, name) => sum + (car.parts.get(name)?.index?.count ?? 0) / 3, 0);

function boxOf(car: StreetCar, part: (typeof STREET_CAR.parts)[number], keep: (kind: number, x: number, z: number) => boolean): THREE.Box3 {
  const geometry = car.parts.get(part), place = geometry?.getAttribute('position'), look = geometry?.getAttribute('_look'), box = new THREE.Box3(), at = new THREE.Vector3();
  if (place && look) for (let i = 0; i < place.count; i++) {
    at.fromBufferAttribute(place, i);
    if (keep(Math.round(look.getW(i) * 255), at.x, at.z)) box.expandByPoint(at);
  }
  return box;
}

test('a car near the player has all its parts, and it does not flicker at the edge', () => {
  const { ahead, behind } = STREET_FLEET;
  assert.ok(isNear(STREET_FLEET, false, 5) && isNear(STREET_FLEET, false, -5));
  assert.ok(!isNear(STREET_FLEET, true, ahead[1] + 1) && !isNear(STREET_FLEET, true, -behind[1] - 1));
  const middle = (ahead[0] + ahead[1]) / 2;
  assert.equal(isNear(STREET_FLEET, true, middle), true);
  assert.equal(isNear(STREET_FLEET, false, middle), false);
});

test('wheels roll with the road at a crawl and never spin fast enough to seem to stand still', () => {
  assert.ok(Math.abs(spun(0, 3, 0.33, 0.1) - 3 / 0.33 * 0.1) < 1e-9);
  assert.ok(spun(0, 40, 0.33, 1 / 60) <= STREET_FLEET.fastestSpin / 60 + 1e-9);
  assert.ok(spun(6.2, 40, 0.33, 0.1) < Math.PI * 2);
});

test('spokes show at a crawl and are soft rings at the speed of the road', () => {
  assert.equal(meltAt(0, 0.33), 0);
  assert.equal(meltAt(3.5, 0.33), 0);
  assert.equal(meltAt(ROAD_TRAFFIC.oncomingCrawl, 0.33) < 0.5, true);
  assert.equal(meltAt(15, 0.33), 1);
  assert.equal(meltAt(-15, 0.33), 1);
  const rising = Array.from({ length: 40 }, (_, i) => meltAt(i * 0.4, 0.33));
  assert.ok(rising.every((share, i) => i === 0 || share >= (rising[i - 1] ?? 0)));
});

test('one number carries both the turn of a wheel and how far its spokes are melted', () => {
  const { steps } = STREET_CAR.wheel, whole = Math.PI * 2;
  for (const turn of [0, 0.7, 3.1, 6.28]) for (const melt of [0, 0.25, 0.6, 1]) {
    const packed = turnWith(turn, melt);
    assert.ok(Math.abs(Math.cos(packed) - Math.cos(turn)) < 1e-9 && Math.abs(Math.sin(packed) - Math.sin(turn)) < 1e-9);
    assert.ok(Math.abs(Math.floor(packed / whole) / steps - melt) <= 0.5 / steps + 1e-9, `${turn} ${melt}`);
  }
});

test('warning lamps fade in and out', () => {
  const seen = Array.from({ length: 200 }, (_, i) => blinkAt(i / 200));
  assert.ok(Math.min(...seen) === 0 && Math.max(...seen) === 1 && seen.some((share) => share > 0.2 && share < 0.8));
});

test('every new car holds its parts within the budget', async () => {
  for (const name of STREET) {
    const car = await opened(name), near = trianglesOf(car, ['Body', 'Trim', 'Glass']), far = trianglesOf(car, ['Far']);
    assert.ok(fileOf(name).length <= LIMIT.bytes, `${name} ${fileOf(name).length}`);
    assert.ok(near > 20000 && near <= LIMIT.near && far > 1500 && far <= LIMIT.far, `${name} ${near} ${far}`);
  }
});

test('the glow of each new car sits on its own lamps', async () => {
  for (const name of STREET) {
    const car = await opened(name);
    for (const [end, kind] of [['head', STREET_CAR.kinds.day], ['tail', STREET_CAR.kinds.tail]] as const) {
      const lamp = boxOf(car, 'Trim', (own, x) => own === kind && x > 0.3), [x, y, z] = TRAFFIC_LAMPS[name][end];
      assert.ok(!lamp.isEmpty(), `${name} ${end}`);
      assert.ok(lamp.expandByScalar(0.09).containsPoint(new THREE.Vector3(x, y, z)), `${name} ${end} ${JSON.stringify(lamp)}`);
    }
  }
});

test('the face, the back plate and the lenses in the shader are those of every new car', async () => {
  const { wheel: { face, back }, kinds } = STREET_CAR;
  for (const name of STREET) {
    const car = await opened(name), { axles } = car, rim = boxOf(car, 'Trim', (kind, x) => kind === kinds.front && x > 0), corners = new Set<number>();
    assert.ok(Math.abs(rim.max.x - face) < 0.02, `${name} face ${rim.max.x}`);
    const geometry = car.parts.get('Trim'), place = geometry?.getAttribute('position'), look = geometry?.getAttribute('_look');
    assert.ok(place && look, name);
    for (let i = 0; i < place.count; i++) {
      const y = place.getY(i) - axles.x, z = place.getZ(i) - axles.y, out = Math.hypot(y, z) / axles.x;
      if (Math.round(look.getW(i) * 255) !== kinds.front || Math.abs(place.getX(i) - back.at) >= back.near || out <= back.from) continue;
      assert.ok(out < 0.6, `${name} ${out}`);
      corners.add(Math.round(Math.atan2(y, z) * 100));
    }
    assert.ok(corners.size >= 16 && corners.size <= 17, `${name} ${corners.size}`);
    assert.ok(Math.cos(Math.PI / 16) * back.grow > 1.02, 'the straight edges of the plate reach the round rim');
    const line = lensLine(geometry), patch = boxOf(car, 'Far', (kind, x) => kind === kinds.day && x > 0);
    assert.ok(line, name);
    for (const { x, y } of line) assert.ok(x > patch.min.x && x < patch.max.x && y > patch.min.y && y < patch.max.y, `${name} ${x} ${y} ${JSON.stringify(patch)}`);
    assert.ok(Math.abs(line[0].distanceTo(line[1]) / 2 - STREET_CAR.lamp.apart) < 0.01, `${name} ${line[0].distanceTo(line[1])}`);
  }
});

test('the wheels of every driving car are closed by their plate, and a parked car keeps its open ones', async () => {
  const { wheel: { back }, kinds } = STREET_CAR;
  for (const name of STREET) {
    const parked = await opened(name), { axles } = parked, before = parked.parts.get('Trim')?.getAttribute('position'), trim = createStreetFleet(await sceneOf(name), 2)?.meshes.find((mesh) => mesh.name === 'street-trim')?.geometry, place = trim?.getAttribute('position'), look = trim?.getAttribute('_look'), uv = trim?.getAttribute('uv');
    assert.ok(before && place && look && uv && before.count === place.count, name);
    const out = (row: number): number => Math.hypot(place.getY(row) - axles.x, place.getZ(row) - axles.y) / axles.x, rim = Array.from({ length: place.count }, (_, row) => row).filter((row) => Math.round(look.getW(row) * 255) === kinds.front && place.getX(row) > 0), plate = rim.filter((row) => Math.abs(place.getX(row) - before.getX(row)) > 1e-6), high = place.getX(plate[0] ?? 0);
    assert.ok(plate.length > 16 && plate.length < 30, `${name} ${plate.length}`);
    assert.ok(rim.every((row) => out(row) > back.from || place.getX(row) <= high), `${name} something stands in front of the plate`);
    const corners = plate.map((row) => new THREE.Vector2(place.getY(row) - axles.x, place.getZ(row) - axles.y).divideScalar(axles.x)).filter((corner) => corner.length() > back.from).toSorted((a, b) => a.angle() - b.angle()), opening = Math.min(...rim.filter((row) => place.getX(row) > high + 1e-4).map(out));
    const edge = Math.min(...corners.map((corner, at) => corner.clone().add(corners[(at + 1) % corners.length] ?? corner).length() / 2));
    assert.ok(edge > opening - 0.005 && Math.max(...plate.map(out)) < Math.max(...rim.map(out)), `${name} ${edge} ${opening}`);
    for (const row of rim) assert.ok(Math.abs(uv.getX(row) - before.getX(row)) < 1e-6 && Math.abs((place.getY(row) - axles.x) * uv.getY(row) - (before.getY(row) - axles.x) * (plate.includes(row) ? back.grow : 1)) < 1e-6, name);
  }
});

test('the box that traffic thinks with is the car on the road', async () => {
  for (const name of STREET) {
    const { bounds } = await opened(name), size = bounds.getSize(new THREE.Vector3()), box = VEHICLE_MODELS.car[TRAFFIC_LOOK.models.car.indexOf(name)];
    assert.ok(box, name);
    assert.ok(Math.abs(box.length - size.z) < 0.03 && Math.abs(box.width - size.x) < 0.03 && Math.abs(box.height - bounds.max.y) < 0.03, `${name} ${JSON.stringify(bounds)}`);
  }
});

test('the coast race loads every car it can send, and no other', () => {
  const wanted = roadModels(ROAD_TRAFFIC.cars);
  for (const index of ROAD_TRAFFIC.cars) assert.ok(wanted.has(TRAFFIC_LOOK.models.car[index] ?? 'police'));
  assert.ok(wanted.has('van') && wanted.has('truck') && wanted.has('bus') && !wanted.has('police') && !wanted.has('ambulance'));
});

test('a fleet draws each car once, near or far', async () => {
  const fleet = createStreetFleet(await sceneOf('lido'), 8), paint = new THREE.Color(0xaa2222), stand = new THREE.Matrix4();
  assert.ok(fleet);
  const count = (name: string): number => fleet.meshes.find((mesh) => mesh.name === `street-${name}`)?.count ?? -1, near = { speed: 20, braking: true, hurt: false, plate: 3 };
  fleet.begin(0, 0);
  for (const ahead of [10, 40, 300]) fleet.put(stand, paint, { key: {}, ahead, ...near });
  fleet.end();
  assert.deepEqual(['body', 'trim', 'glass', 'far'].map(count), [2, 2, 2, 1]);
  const state = fleet.meshes.find(({ name }) => name === 'street-trim')?.geometry.getAttribute('aCar');
  assert.equal(Math.floor((state?.getW(0) ?? 0) / Math.PI / 2), STREET_CAR.wheel.steps, 'a car that comes into view at speed has its rings at once');
  fleet.begin(0.016, 0);
  fleet.end();
  assert.ok(fleet.meshes.every((mesh) => mesh.count === 0 && !mesh.visible));
  assert.deepEqual(fleet.glass.map(({ name }) => name), ['street-glass']);
});
