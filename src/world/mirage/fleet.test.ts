import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack, type Track } from '../../../sim/track.ts';
import { readModel } from '../../render/models.ts';
import { boatMatrix, FLEET, fitOut, floats, FRAGMENT, FRAGMENT_PARS, HULL_MAP, hullAway, hullMap, litMasts, masthead, planFleet, RIG, sheerAt, VERTEX } from './fleet.ts';
import { coarseLocator, LAND } from './ground-plan.ts';
import { HARBOUR, harbourPlace } from './harbour.ts';
import type { LandNote } from './land.ts';
import { shapeOf } from './landmark-skin.ts';
import { openPack } from './pack.ts';
import { portMatrix } from './port.ts';
import { lineAway, seaLine } from './sea-line.ts';
import { depthAt } from './water.ts';

await MeshoptDecoder.ready;

const QUAY = { from: -250, to: 190, sea: 80 } as const, BOAT = { triangles: 1150, long: [10, 12], wide: [3.6, 4.4], mast: 5, draught: -0.4, sideways: 0.2, stern: [1.4, 5.4], clear: 0.9, near: 1.6, deep: 1 } as const;
const RIDE = { seconds: 20, step: 0.1, slack: 0.02, swing: [0.2, 0.45] } as const;
const bytes = (path: string): ArrayBuffer => new Uint8Array(readFileSync(path)).buffer;
const shore = new Uint8Array(openPack<LandNote>(bytes('public/mirage/coast/land.bin'), MeshoptDecoder).part('shore'));
const { scene } = await readModel(bytes('public/mirage/landmarks/fishing-boat.glb'), ''), shape = shapeOf({ root: scene, pictures: {} }, FLEET.part);
const track = buildTrack(MIRAGE_COAST), fleet = planFleet(track, shore), locate = coarseLocator(track);

function lineSide({ samples }: Track, x: number, z: number): number {
  let least = Infinity, side = 0;
  for (const sample of samples) {
    const away = Math.hypot(sample.x - x, sample.z - z);
    if (sample.s < 1700 || sample.s > SKY.closes || away >= least) continue;
    least = away;
    side = (x - sample.x) * sample.nx + (z - sample.z) * sample.nz;
  }
  return side;
}

test('every planned boat finds open water, clear of the road, the port and the others', () => {
  const port = portMatrix().invert(), place = new THREE.Vector3(), anchored = fleet.filter(({ moored }) => !moored);
  const planned = FLEET.waters.reduce((sum, { boats }) => sum + boats, 0);
  assert.ok(anchored.length > planned && anchored.length <= planned + FLEET.beside.boats, `${anchored.length} of ${planned}`);
  anchored.forEach(({ x, z }, i) => {
    assert.ok(floats(shore, x, z), `boat ${i} is aground`);
    assert.ok(Math.abs(locate(x, z).lateral) >= FLEET.road, `boat ${i} is on the road`);
    for (const other of fleet) assert.ok(other === anchored[i] || Math.hypot(other.x - x, other.z - z) >= FLEET.apart, `boat ${i} touches another`);
    place.set(x, 0, z).applyMatrix4(port);
    assert.ok(place.x < QUAY.from || place.x > QUAY.to || place.z > QUAY.sea, `boat ${i} lies at the quay of the port`);
  });
});

test('the way of the plane and the speedboat stays free, with a few boats close beside it to show the speed', () => {
  const line = seaLine(track), away = fleet.map(({ x, z }) => lineAway(line, x, z, 1700, SKY.closes)), sides = new Set<number>();
  away.forEach((metres, i) => assert.ok(metres >= 34, `boat ${i} lies ${metres} m from the middle of the way`));
  fleet.forEach((boat, i) => assert.ok(lineAway(line, boat.x, boat.z, SKY.nose, SKY.leaps + 40) >= 24, `boat ${i} lies under the ramp`));
  const guides = fleet.filter((_, i) => (away[i] ?? 0) < 45.5);
  assert.ok(guides.length >= FLEET.beside.boats, String(guides.length));
  for (const { x, z } of guides) sides.add(Math.sign(lineSide(line, x, z)));
  assert.equal(sides.size, 2);
});

test('the boats at the harbour wall lie with their stern to it, side by side', () => {
  const wall = harbourPlace(track), [ox, oz] = wall.place(0, 0), [ix, iz] = wall.place(0, 1), corner = new THREE.Vector3(), moored = fleet.filter((boat) => boat.moored), front = HARBOUR.quay.back - HARBOUR.quay.deep / 2;
  const behind = (x: number, z: number): number => (x - ox) * (ix - ox) + (z - oz) * (iz - oz);
  assert.ok(moored.length > 15, String(moored.length));
  moored.forEach((boat, i) => {
    for (const side of [-1, 1]) {
      corner.set(side * BOAT.stern[0], 0, -BOAT.stern[1]).applyMatrix4(boatMatrix(boat));
      assert.ok(behind(corner.x, corner.z) < front - BOAT.clear && behind(corner.x, corner.z) > front - BOAT.near, `boat ${i} ${behind(corner.x, corner.z)}`);
    }
    assert.ok(depthAt(shore, boat.x, boat.z) > BOAT.deep, `boat ${i} is aground`);
    const next = moored[i + 1];
    if (next) assert.ok(Math.hypot(next.x - boat.x, next.z - boat.z) > (boat.size + next.size) / 2 * BOAT.wide[1], `boat ${i} touches its neighbour`);
  });
});

test('the boat is light, sits in the water and faces outward', () => {
  const position = shape.getAttribute('position'), index = shape.getIndex(), box = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute), size = box.getSize(new THREE.Vector3());
  assert.ok(index && index.count / 3 <= BOAT.triangles, String((index?.count ?? 0) / 3));
  assert.ok(size.z > BOAT.long[0] && size.z < BOAT.long[1] && size.x > BOAT.wide[0] && size.x < BOAT.wide[1], size.toArray().join(' '));
  assert.ok(box.min.y < BOAT.draught && box.max.y > BOAT.mast);
  const triangle = new THREE.Triangle(), face = new THREE.Vector3(), middle = new THREE.Vector3();
  let hull = 0;
  for (let i = 0; i < index.count; i += 3) {
    triangle.setFromAttributeAndIndices(position, index.getX(i), index.getX(i + 1), index.getX(i + 2));
    triangle.getMidpoint(middle);
    if (middle.y > 0) continue;
    hull++;
    const lengthwise = Math.abs(triangle.getNormal(face).x) < BOAT.sideways;
    assert.ok((lengthwise ? face.z * middle.z : face.x * middle.x) > 0, `the hull is inside out at ${middle.toArray().join(' ')}`);
  }
  assert.ok(hull > 10, String(hull));
});

test('a lamp rides at the head of the mast of every boat that carries one', () => {
  const masts = litMasts(fleet), carriers = fleet.filter(({ lamp }) => lamp), rest = new THREE.Vector3(), foot = new THREE.Vector3(), head = new THREE.Vector3(), heave = FLEET.sway.heave[0];
  assert.equal(masts.length, carriers.length);
  assert.ok(masts.length > fleet.length / 2 && masts.length < fleet.length);
  carriers.forEach((boat, i) => {
    const mast = masts[i], matrix = boatMatrix(boat), long = rest.set(...FLEET.lamp.at).length() * boat.size;
    assert.ok(mast);
    rest.applyMatrix4(matrix);
    foot.set(0, 0, 0).applyMatrix4(matrix);
    let widest = 0;
    for (let seconds = 0; seconds < RIDE.seconds; seconds += RIDE.step) {
      masthead(mast, seconds, head);
      widest = Math.max(widest, Math.hypot(head.x - rest.x, head.z - rest.z));
      assert.ok(Math.abs(head.distanceTo(foot) - long) < heave * boat.size + RIDE.slack, `boat ${i} loses its lamp`);
      assert.ok(head.y > LAND.seaLevel + BOAT.mast * FLEET.scale[0]);
    }
    assert.ok(widest > RIDE.swing[0] && widest < RIDE.swing[1], `boat ${i} swings its lamp by ${widest}`);
  });
});

test('the map of the hulls tells how far the next boat is, from every side', () => {
  const { pixels, at: [x0, z0, half] } = hullMap(fleet), step = half * 2 / HULL_MAP.size, place = new THREE.Vector3(), slack = step + (HULL_MAP.reach + HULL_MAP.inset) / 255;
  const read = (x: number, z: number): number => (pixels[Math.floor((z - z0 + half) / step) * HULL_MAP.size + Math.floor((x - x0 + half) / step)] ?? 255) / 255 * (HULL_MAP.reach + HULL_MAP.inset) - HULL_MAP.inset;
  for (const boat of fleet) {
    const matrix = boatMatrix(boat);
    place.set(0, 0, -1).applyMatrix4(matrix);
    assert.ok(read(place.x, place.z) < 0);
  }
  for (const boat of fleet.filter(({ moored }) => !moored)) for (const [across, along] of [[3.4, -1], [-3.4, 1], [0, 7], [0.6, -8]] as const) {
    place.set(across, 0, along).applyMatrix4(boatMatrix(boat));
    assert.ok(Math.abs(read(place.x, place.z) - hullAway(across, along) * boat.size) < slack, `${across} ${along}`);
  }
  assert.ok([0, HULL_MAP.size - 1, pixels.length - 1].every((i) => pixels[i] === 255));
});

test('the outline of the hull is as wide as the model at the water', () => {
  assert.ok(hullAway(0, 0) < -1.5 && hullAway(3, 0) > 1 && hullAway(0, 6) > 1 && hullAway(0, -6) > 0.8);
  const position = shape.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(position.getX(i)), y = position.getY(i), z = position.getZ(i);
    if (y > 0 && y < 0.05 && x < RIG.skin.half) assert.ok(Math.abs(hullAway(x, z)) < 0.12, `${x} ${z}: ${hullAway(x, z)}`);
  }
});

test('the rigged boat keeps every part of the model and only adds light, thin and closed ones', () => {
  const dressed = fitOut(shape), before = shape.getAttribute('position'), after = dressed.getAttribute('position'), fit = dressed.getAttribute('_fit'), faces = dressed.getIndex(), kinds = new Map<number, number>();
  assert.ok(faces && faces.count / 3 <= BOAT.triangles, String((faces?.count ?? 0) / 3));
  for (let i = 0; i < before.count; i += 7) for (const read of [(from: typeof before) => from.getX(i), (from: typeof before) => from.getY(i), (from: typeof before) => from.getZ(i)]) assert.ok(Math.abs(read(before) - read(after)) < 1e-5);
  for (let i = 0; i < fit.count; i++) {
    kinds.set(fit.getX(i), (kinds.get(fit.getX(i)) ?? 0) + 1);
    assert.ok(fit.getY(i) >= 0 && fit.getY(i) <= 1);
  }
  assert.deepEqual([...kinds.keys()].sort(), Object.values(RIG.parts));
  for (let i = 0; i < faces.count; i += 3) assert.ok(new Set([0, 1, 2].map((k) => fit.getX(faces.getX(i + k)))).size === 1, 'a face belongs to one part only');
  assert.ok(sheerAt(-5.4) > sheerAt(-0.74) && sheerAt(5.7) > 2 && Math.abs(sheerAt(1.48) - 1.2) < 1e-9);
});

test('the shader of the boats holds plain numbers and never divides the rigging away', () => {
  for (const source of [VERTEX.declare, VERTEX.body, FRAGMENT_PARS, FRAGMENT]) assert.doesNotMatch(source, /undefined|NaN|Infinity|\[object|\(-?\d+[,)]|, -?\d+[,)]/);
  assert.match(VERTEX.body, /max\(0\.0, polePixel - _fit\.z\)/);
});
