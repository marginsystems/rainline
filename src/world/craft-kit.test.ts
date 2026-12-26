import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { freshParts, type CraftParts } from '../../sim/mirage/craft.ts';
import { bareModel } from '../../test/bare-model.ts';
import { BARE, createCoatUniforms } from './car-coat.ts';
import { CRAFT_KIND } from './craft-coat.ts';
import { CRAFT_KIT, craftModel, craftShifts, createCraftKit, ownCraft, pipesBehind, shiftCraft, type CraftModel } from './craft-kit.ts';
import { HOW_OPEN, KIT_SLOTS, LID_NODES, LID_PACK, LIDS, lidSlot, poseLids, TAUT_SLOT, type LidNote } from './craft-lids.ts';
import { CRAFT, CRAFT_NODES, freshPose, LEVEL, MATRIX, poseCraft } from './craft-pose.ts';
import { openPack } from './mirage/pack.ts';
import { FLEET } from './rival-fleet.ts';

const LIMITS = { full: { triangles: 100000, bytes: 1.4e6 }, light: { triangles: 21500, bytes: 3e5 }, lids: 4e5 } as const;
const BODY = { x: 1.1, low: 0.09, high: 1.2, back: -2.12, front: 2.42 } as const;
const PLANE: CraftParts = { wheels: 1, tail: 1, wings: 1, jet: 1, hull: 0 }, BOAT: CraftParts = { wheels: 1, tail: 1, wings: 0, jet: 1, hull: 1 };
const JUST = Object.fromEntries(Object.keys(freshParts()).map((part) => [part, 0.001])) as unknown as CraftParts;

await MeshoptDecoder.ready;
const lids = openPack<LidNote>(Uint8Array.from(readFileSync(`public/${LID_PACK.file}`)).buffer, MeshoptDecoder), scenes = { full: await bareModel(`public/${CRAFT_KIT.files.full}`), light: await bareModel(`public/${CRAFT_KIT.files.light}`) } as const;
const own = craftModel(scenes.full, lids, CRAFT_KIT.own, 'full'), kits: Readonly<Record<string, CraftModel>> = { [CRAFT_KIT.own]: own, ...Object.fromEntries(FLEET.map(({ id }) => [id, craftModel(scenes.light, lids, id)])) }, light = craftModel(scenes.light, lids, CRAFT_KIT.own);
const triangles = ({ shapes }: CraftModel): number => [...shapes.values()].reduce((sum, shape) => sum + (shape.getIndex()?.count ?? 0) / 3, 0);

function poseOf({ frames }: CraftModel, parts: CraftParts): Float32Array {
  const pose = new Float32Array(KIT_SLOTS * MATRIX);
  poseCraft(parts, 0.35, LEVEL, pose);
  poseLids(parts, frames, pose);
  return pose;
}

function everyPoint({ shapes }: CraftModel, pose: Float32Array, visit: (at: THREE.Vector3, slot: number, rest: THREE.Vector3) => void): void {
  const at = new THREE.Vector3(), rest = new THREE.Vector3(), matrices = Array.from({ length: KIT_SLOTS }, (_, slot) => {
    const matrix = new THREE.Matrix4().fromArray(pose, slot * MATRIX);
    matrix.elements[HOW_OPEN] = 0;
    return matrix;
  });
  for (const shape of shapes.values()) {
    const place = shape.getAttribute('position'), bone = shape.getAttribute('skinIndex');
    for (let i = 0; i < place.count; i++) {
      const slot = bone.getX(i), matrix = matrices[slot];
      if (matrix && pose[slot * MATRIX + 15] === 1) visit(at.copy(rest.fromBufferAttribute(place, i)).applyMatrix4(matrix), slot, rest);
    }
  }
}

function boxAt(model: CraftModel, parts: CraftParts): THREE.Box3 {
  const box = new THREE.Box3();
  everyPoint(model, poseOf(model, parts), (at, slot) => { if (slot < CRAFT_NODES.length) box.expandByPoint(at); });
  return box;
}

test('both kits have every part in three finishes and stay within their size', () => {
  for (const [car, model] of Object.entries(kits)) {
    const size = car === CRAFT_KIT.own ? 'full' : 'light', shown = new Set<number>();
    assert.deepEqual([...model.shapes.keys()], [...CRAFT_KIT.finishes]);
    everyPoint(model, new Float32Array(KIT_SLOTS * MATRIX).fill(1), (_, slot) => shown.add(slot));
    if (size === 'full') assert.equal(shown.size, KIT_SLOTS);
    assert.ok(triangles(model) < LIMITS[size].triangles, `${car}: ${triangles(model)} triangles`);
    assert.ok(statSync(`public/${CRAFT_KIT.files[size]}`).size < LIMITS[size].bytes, size);
  }
  assert.ok(statSync(`public/${LID_PACK.file}`).size < LIMITS.lids);
});

test('only our own car in full size wears the taut fender, and it lies still on the body', () => {
  const kinds = ({ shapes }: CraftModel): Set<number> => {
    const found = new Set<number>();
    for (const shape of shapes.values()) {
      const note = shape.getAttribute('aCraft'), bone = shape.getAttribute('skinIndex');
      for (let i = 0; i < note.count; i++) if (bone.getX(i) === TAUT_SLOT) found.add(note.getW(i));
    }
    return found;
  };
  assert.deepEqual([...kinds(own)], [CRAFT_KIND.taut]);
  for (const model of [light, ...FLEET.map(({ id }) => kits[id] ?? light)]) assert.equal(kinds(model).size, 0);
  for (const parts of [PLANE, BOAT]) everyPoint(own, poseOf(own, parts), (at, slot, rest) => { if (slot === TAUT_SLOT) assert.ok(at.distanceTo(rest) < 1e-6 && Math.abs(at.x) > 0.8 && at.z < -0.4); });
});

test('everything starts and ends inside the body', () => {
  const outside = new Map<string, number>();
  for (const model of [own, light]) everyPoint(model, poseOf(model, JUST), ({ x, y, z }, slot) => {
    const over = Math.max(Math.abs(x) - BODY.x, BODY.low - y, y - BODY.high, BODY.back - z, z - BODY.front), name = CRAFT_NODES[slot]?.name;
    if (name && over > 0) outside.set(name, Math.max(outside.get(name) ?? 0, over));
  });
  assert.deepEqual([...outside], []);
});

test('a lid takes over from the skin of its car where that skin is', () => {
  const step = 0.002, every = (share: number): CraftParts => ({ wheels: 0, tail: share, wings: share, jet: share, hull: 0 }), drawn = (pose: Float32Array, slot: number): boolean => pose[slot * MATRIX + 15] === 1;
  for (const [car, model] of Object.entries(kits)) {
    let far = 0, seen = 0, before = poseOf(model, every(0));
    for (let share = 0; share < 0.2; share += step) {
      const pose = poseOf(model, every(share)), come = new Set(LID_NODES.map(lidSlot).filter((slot) => drawn(pose, slot) && !drawn(before, slot)));
      if (come.size > 0) everyPoint(model, pose, (at, slot, rest) => {
        if (!come.has(slot)) return;
        seen += 1;
        far = Math.max(far, at.distanceTo(rest));
      });
      before = pose;
    }
    assert.ok(LID_NODES.every((name) => drawn(before, lidSlot(name))) && seen > 1000 && far < 0.015, `${car}: ${far} m`);
  }
});

test('the plane spans about nine metres and the boat stands on its keel', () => {
  for (const model of [own, light]) {
    const plane = boxAt(model, PLANE), boat = boxAt(model, BOAT);
    assert.ok(plane.max.x > 4.3 && plane.max.x < 4.6 && Math.abs(plane.max.x + plane.min.x) < 0.01);
    assert.ok(plane.min.y > 0 && plane.max.y > 1.5 && plane.max.y < 1.8);
    assert.ok(boat.min.y < -0.2 && boat.min.y > -0.32 && boat.max.z > 2.85 && boat.max.x < 1.65);
  }
});

test('the light kit keeps the outline of the full one', () => {
  for (const parts of [PLANE, BOAT]) {
    const full = boxAt(own, parts), small = boxAt(light, parts);
    assert.ok(full.min.distanceTo(small.min) < 0.06 && full.max.distanceTo(small.max) < 0.06);
  }
});

test('faces and normals look the same way, on both sides', () => {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), way = new THREE.Vector3();
  for (const { shapes } of [own, light]) for (const [finish, shape] of shapes) {
    const place = shape.getAttribute('position'), normal = shape.getAttribute('normal'), bone = shape.getAttribute('skinIndex'), index = shape.getIndex();
    let wrong = 0, all = 0;
    for (let i = 0; index && i < index.count; i += 3) {
      const [p, q, r] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
      if (bone.getX(p) >= CRAFT_NODES.length) continue;
      a.fromBufferAttribute(place, p);
      b.fromBufferAttribute(place, q).sub(a);
      c.fromBufferAttribute(place, r).sub(a);
      way.fromBufferAttribute(normal, p).add(a.fromBufferAttribute(normal, q)).add(a.fromBufferAttribute(normal, r));
      all += 1;
      if (b.cross(c).dot(way) < 0) wrong += 1;
    }
    assert.ok(wrong < all * 0.004, `${finish}: ${wrong} of ${all} faces look away from their normals`);
  }
});

test('only the parts that are lamps, hot metal, lids, hinges or holes are marked, the rest is plain skin', () => {
  const kinds = new Map<string, Set<number>>();
  for (const shape of own.shapes.values()) {
    const bone = shape.getAttribute('skinIndex'), note = shape.getAttribute('aCraft');
    for (let i = 0; i < note.count; i++) {
      const slot = bone.getX(i), family = slot === TAUT_SLOT ? 'fender' : slot >= CRAFT_NODES.length ? 'lid' : CRAFT_NODES[slot]?.name.replace(/(\d+|[LR])$/, '') ?? '';
      kinds.set(family, (kinds.get(family) ?? new Set()).add(note.getW(i)));
    }
  }
  const of = (family: string): number[] => [...kinds.get(family) ?? []].sort((a, b) => a - b), { part, hole, left, right, tail, plain, hot, hinge, steel, taut, lid } = CRAFT_KIND;
  assert.deepEqual([of('LampWing'), of('LampTail'), of('WingInner'), of('fender'), of('Keel'), of('lid')], [[left, right], [tail], [part], [taut], [], [part, hole, plain, hinge, steel].map((kind) => kind + lid)]);
  for (const name of ['Nozzle', 'Petal', 'Seal']) assert.ok(of(name).includes(hot) && !of(name).includes(left), name);
});

test('the hinge pins of every lid can shrink to nothing on their own axle', () => {
  for (const [car, { shapes, frames }] of Object.entries(kits)) {
    let seen = 0;
    for (const shape of shapes.values()) {
      const place = shape.getAttribute('position'), bone = shape.getAttribute('skinIndex'), note = shape.getAttribute('aCraft');
      for (let i = 0; i < note.count; i++) {
        if (note.getW(i) !== CRAFT_KIND.hinge + CRAFT_KIND.lid) continue;
        const frame = frames.get(LID_NODES[bone.getX(i) - CRAFT_NODES.length] ?? ''), beside = new THREE.Vector3(note.getX(i), note.getY(i), note.getZ(i));
        assert.ok(frame && beside.length() < 0.0076, car);
        const axle = new THREE.Vector3(...frame.x), shrunk = new THREE.Vector3().fromBufferAttribute(place, i).sub(beside).sub(new THREE.Vector3(...frame.at));
        assert.ok(shrunk.cross(axle).length() < 2e-4, car);
        seen += 1;
      }
    }
    assert.ok(seen > 200, `${car}: ${seen}`);
  }
});

test('the exhausts go out as the stern opens and burn again when it is shut', () => {
  const boost = { burn: 0.8, flash: 0.5, swell: 1, lit: true, spent: false }, [from, to] = CRAFT_KIT.douses;
  assert.equal(pipesBehind(0, boost), boost);
  let last = boost.burn;
  for (let jet = from + 0.01; jet <= to; jet += 0.01) {
    const { burn, flash, lit } = pipesBehind(jet, boost);
    assert.ok(burn < last && flash <= boost.flash && !lit);
    last = burn;
  }
  assert.ok(pipesBehind(from + 0.001, boost).burn > boost.burn * 0.99);
  assert.deepEqual([pipesBehind(1, boost).burn, pipesBehind(1, boost).flash], [0, 0]);
});

test('the kit is drawn only while a part is out, in one draw per finish', () => {
  const root = new THREE.Group(), kit = createCraftKit(light, () => ({ bare: new THREE.MeshPhysicalMaterial(), fitted: BARE }), createCoatUniforms(), { root, view: 0 }), meshes = kit.group.children;
  assert.equal(meshes.length, CRAFT_KIT.finishes.length);
  assert.equal(kit.group.visible, false);
  kit.pose(PLANE, 0.5, LEVEL, 0);
  assert.equal(kit.group.visible, true);
  kit.pose(freshParts(), 0, LEVEL, 0);
  assert.equal(kit.group.visible, false);
  kit.pose(PLANE, 1, LEVEL, 0);
  const { middle, radius } = CRAFT_KIT.around, centre = new THREE.Vector3(...middle);
  for (const parts of [PLANE, BOAT]) everyPoint(own, poseOf(own, parts), (at) => assert.ok(centre.distanceTo(at) < radius));
  for (const mesh of meshes) {
    assert.ok(mesh instanceof THREE.SkinnedMesh);
    const { skeleton } = mesh, held = [...(skeleton.boneMatrices ?? [])];
    skeleton.computeBoneTexture();
    skeleton.update();
    assert.ok(held.some((value) => value !== 0));
    assert.deepEqual([...(skeleton.boneMatrices ?? [])].slice(0, held.length), held);
  }
});

test('the kit of our car takes over what the car does to its own finishes', () => {
  const from = new THREE.MeshPhysicalMaterial({ roughness: 0.3 }), kit = ownCraft(light, () => ({ from, fitted: BARE }), createCoatUniforms(), { root: new THREE.Group(), view: 0 });
  from.roughness = 0.7;
  from.envMapIntensity = 0.25;
  from.clearcoatRoughness = 0.11;
  kit.follow();
  for (const made of kit.made.values()) assert.ok(made !== from && made instanceof THREE.MeshPhysicalMaterial && made.roughness === 0.7 && made.envMapIntensity === 0.25 && made.clearcoatRoughness === 0.11);
});

test('a rival wears the kit where its own body needs it', () => {
  const pose = freshPose(), shifts = craftShifts({ fins: [0.1, -0.2, 0.3], jet: [0, 0.05, -0.1], floats: [-0.07, 0, 0] }), at = (name: string): number => CRAFT_NODES.findIndex((node) => node.name === name) * MATRIX + 12;
  poseCraft(PLANE, 0, LEVEL, pose);
  poseCraft({ ...PLANE, hull: 1 }, 0, LEVEL, pose);
  const before = pose.slice();
  shiftCraft(pose, shifts);
  const shift = (name: string): number[] => [0, 1, 2].map((k) => Number(((pose[at(name) + k] ?? 0) - (before[at(name) + k] ?? 0)).toFixed(5)));
  assert.deepEqual([shift('FinL'), shift('FinR'), shift('LampTailR'), shift('Nozzle'), shift('Petal3'), shift('WingInnerL'), shift('KeelMid'), shift('SponsonR'), shift('ArmFrontL')], [[0.1, -0.2, 0.3], [-0.1, -0.2, 0.3], [-0.1, -0.2, 0.3], [0, 0.05, -0.1], [0, 0.05, -0.1], [0, 0, 0], [0, 0, 0], [0.07, 0, 0], [-0.07, 0, 0]]);
  assert.ok(FLEET.every(({ craft }) => craft));
});

test('the opening at the back lets the nozzle through', () => {
  const { visor, tailDoor } = LIDS, { at: [, y], tube, collar } = CRAFT.jet, [[left, top], [right]] = visor.outline, [, [, low]] = tailDoor.outline;
  assert.ok(-left > tube.radius + 0.05 && right > collar.radius[1]);
  assert.ok(y + collar.radius[1] < top && y - tube.radius > low - 0.05);
});
