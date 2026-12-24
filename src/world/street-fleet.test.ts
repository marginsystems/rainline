import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { VEHICLE_MODELS } from '../../sim/traffic-shapes.ts';
import { ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { readModel } from '../render/models.ts';
import { openStreetCar, STREET_CAR, type StreetCar } from './street-car.ts';
import { blinkAt, createStreetFleet, isNear, spun, STREET_FLEET } from './street-fleet.ts';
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
  fleet.begin(0.016, 0);
  fleet.end();
  assert.ok(fleet.meshes.every((mesh) => mesh.count === 0 && !mesh.visible));
  assert.deepEqual(fleet.glass.map(({ name }) => name), ['street-glass']);
});
