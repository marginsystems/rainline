import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { readModel } from '../../render/models.ts';
import { KINDS, planFleet } from './anchorages.ts';
import { BOAT_SORTS } from './boat-shapes.ts';
import { boatKey, boatMatrix, FLEET, fitOut, FRAGMENT, FRAGMENT_PARS, litMasts, masthead, PLACES, RIG, sheerAt, VERTEX } from './fleet.ts';
import { LAND } from './ground-plan.ts';
import type { LandNote } from './land.ts';
import { shapeOf } from './landmark-skin.ts';
import { openPack } from './pack.ts';

await MeshoptDecoder.ready;

const BOAT = { triangles: 1150, long: [10, 12], wide: [3.6, 4.4], mast: 5, draught: -0.4, sideways: 0.2 } as const;
const RIDE = { seconds: 20, step: 0.1, slack: 0.02, swing: [0.08, 0.7], low: 2.6 } as const;
const bytes = (path: string): ArrayBuffer => new Uint8Array(readFileSync(path)).buffer;
const shore = new Uint8Array(openPack<LandNote>(bytes('public/mirage/coast/land.bin'), MeshoptDecoder).part('shore'));
const { scene } = await readModel(bytes('public/mirage/landmarks/fishing-boat.glb'), ''), shape = shapeOf({ root: scene, pictures: {} }, FLEET.part);
const fleet = planFleet(buildTrack(MIRAGE_COAST), shore);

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
  assert.ok(masts.length > fleet.length * 0.4 && masts.length < fleet.length);
  carriers.forEach((boat, i) => {
    const mast = masts[i], matrix = boatMatrix(boat), long = rest.fromArray(FLEET.lamp.at[boat.kind]).length() * boat.size;
    assert.ok(mast);
    rest.applyMatrix4(matrix);
    foot.set(0, 0, 0).applyMatrix4(matrix);
    let widest = 0;
    for (let seconds = 0; seconds < RIDE.seconds; seconds += RIDE.step) {
      masthead(mast, seconds, head);
      widest = Math.max(widest, Math.hypot(head.x - rest.x, head.z - rest.z));
      assert.ok(Math.abs(head.distanceTo(foot) - long) < heave * boat.size * KINDS[boat.kind].sway + RIDE.slack * 2, `boat ${i} loses its lamp`);
      assert.ok(head.y > LAND.seaLevel + RIDE.low);
    }
    assert.ok(widest > RIDE.swing[0] && widest < RIDE.swing[1], `boat ${i} swings its lamp by ${widest}`);
  });
});

test('the rigged boat keeps every part of the model and only adds light, thin and closed ones', () => {
  const dressed = fitOut(shape), before = shape.getAttribute('position'), after = dressed.getAttribute('position'), fit = dressed.getAttribute('_fit'), faces = dressed.getIndex(), kinds = new Map<number, number>();
  assert.ok(faces && faces.count / 3 <= BOAT.triangles, String((faces?.count ?? 0) / 3));
  for (let i = 0; i < before.count; i += 7) for (const read of [(from: typeof before) => from.getX(i), (from: typeof before) => from.getY(i), (from: typeof before) => from.getZ(i)]) assert.ok(Math.abs(read(before) - read(after)) < 1e-5);
  for (let i = 0; i < fit.count; i++) {
    kinds.set(fit.getX(i), (kinds.get(fit.getX(i)) ?? 0) + 1);
    assert.ok(fit.getY(i) >= 0 && fit.getY(i) <= 1 && fit.getW(i) === BOAT_SORTS.always);
  }
  assert.deepEqual([...kinds.keys()].sort(), Object.values(RIG.parts));
  for (let i = 0; i < faces.count; i += 3) assert.ok(new Set([0, 1, 2].map((k) => fit.getX(faces.getX(i + k)))).size === 1, 'a face belongs to one part only');
  assert.ok(sheerAt(-5.4) > sheerAt(-0.74) && sheerAt(5.7) > 2 && Math.abs(sheerAt(1.48) - 1.2) < 1e-9);
});

test('the shader of the boats holds plain numbers and never divides the rigging away', () => {
  for (const source of [VERTEX.declare, VERTEX.body, FRAGMENT_PARS, FRAGMENT]) assert.doesNotMatch(source, /undefined|NaN|Infinity|\[object|\(-?\d+[,)]|, -?\d+[,)]/);
  assert.match(VERTEX.body, /max\(0\.0, polePixel - _fit\.z\)/);
  assert.ok(FLEET.fold.metres[1] > FLEET.fold.metres[0] * 2, 'the rigging folds into the mast slowly');
  assert.ok(!VERTEX.body.includes('instanceMatrix'));
});

test('yachts and launches share one mesh and tell it which of its boats to show', () => {
  const leisure = (['yacht', 'launch', 'dinghy'] as const).map((kind) => PLACES[kind]);
  assert.ok(leisure.every(({ mesh }) => mesh === 'leisure') && PLACES.fisher.mesh === 'fisher' && PLACES.fisher.sort === BOAT_SORTS.always);
  assert.equal(new Set(leisure.map(({ sort }) => sort)).size, leisure.length);
  for (const { sort, tender } of leisure) assert.ok(tender === 0 || leisure.every((other) => other.sort !== tender) && tender > sort);
});

test('a boat keeps its own key wherever it lies, and it is a share of one', () => {
  for (const boat of fleet) assert.ok(boatKey(boat) >= 0 && boatKey(boat) < 1);
  assert.ok(new Set(fleet.map((boat) => boatKey(boat).toFixed(2))).size > 30);
});
