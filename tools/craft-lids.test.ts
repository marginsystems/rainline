import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { bareModel } from '../test/bare-model.ts';
import { freshParts, type CraftParts } from '../sim/mirage/craft.ts';
import { CRAFT_KIND } from '../src/world/craft-coat.ts';
import { CRAFT_KIT, craftModel, craftShifts, shiftCraft } from '../src/world/craft-kit.ts';
import { LID_LIST, LID_PACK, type LidFrame, type LidNote } from '../src/world/craft-lids.ts';
import { CRAFT_NODES, freshPose, LEVEL, MATRIX, poseCraft } from '../src/world/craft-pose.ts';
import { openPack } from '../src/world/mirage/pack.ts';
import { FLEET } from '../src/world/rival-fleet.ts';
import { cutSkin, envelope, frameOf, GRAINS, type Sheet } from './craft-cut.ts';
import { bodyOf, byteOf, cutFrom, cutLids, LID_BAKE, openingsFor, tautFor } from './craft-lids.ts';

const CARS = [CRAFT_KIT.own, ...FLEET.map(({ id }) => id)], SLACK = 0.03, EDGE = 0.04, JUST = Object.fromEntries(Object.keys(freshParts()).map((part) => [part, 0.001])) as unknown as CraftParts;

await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const pack = openPack<LidNote>(Uint8Array.from(readFileSync(`public/${LID_PACK.file}`)).buffer, MeshoptDecoder), light = await bareModel(`public/${CRAFT_KIT.files.light}`);
const fenders = tautFor(await bodyOf(CRAFT_KIT.own));
const fitOf = (car: string): (typeof FLEET)[number]['craft'] => FLEET.find(({ id }) => id === car)?.craft;

test('every car in the game has all its lids', () => {
  assert.deepEqual(Object.keys(pack.note.cars), CARS);
  for (const { frames, finishes } of Object.values(pack.note.cars)) {
    assert.deepEqual(Object.keys(frames).sort(), LID_LIST.map(({ name }) => name).sort());
    assert.ok(finishes.length > 1 && finishes.includes('Paint'));
  }
});

test('the baked lids belong to the bodies and the openings of today', async () => {
  for (const car of CARS) {
    const skins = cutFrom(await bodyOf(car));
    for (const [name, plan] of Object.entries(openingsFor(fitOf(car)))) {
      const now: LidFrame = frameOf(plan, envelope(cutSkin(skins, plan).ground, plan)), baked = pack.note.cars[car]?.frames[name];
      assert.ok(baked, `${car} ${name}`);
      for (const axis of ['at', 'x', 'y', 'z'] as const) assert.ok(now[axis].length === baked[axis].length && now[axis].every((value, k) => Math.abs(value - (baked[axis][k] ?? 9)) < 1e-4), `${car} ${name} ${axis}: bake the lids again`);
    }
  }
});

test('the baked fenders are the ones of today', () => {
  const seen = (list: ArrayLike<number>, i: number): THREE.Vector3 => new THREE.Vector3(list[i * 4] ?? 0, list[i * 4 + 1] ?? 0, list[i * 4 + 2] ?? 0), from = (list: ArrayLike<number>, i: number): THREE.Vector3 => new THREE.Vector3(list[i * 3] ?? 0, list[i * 3 + 1] ?? 0, list[i * 3 + 2] ?? 0);
  const read = (part: string): ArrayLike<number> => pack.part(`${CRAFT_KIT.own}-${LID_PACK.taut.name}-${part}`), index = read('index'), place = read('place'), aims = read('way');
  const box = new THREE.Box3(), now = new THREE.Box3(), aim = new THREE.Vector3(), aimed = new THREE.Vector3();
  assert.deepEqual(Object.entries(pack.note.cars).filter(([, { taut }]) => taut).map(([car]) => car), [CRAFT_KIT.own]);
  assert.equal(fenders.length, 2);
  assert.equal(index.length, fenders.reduce((sum, skin) => sum + skin.index.length, 0), 'bake the lids again');
  for (let i = 0; i < index.length; i++) {
    box.expandByPoint(seen(place, index[i] ?? 0).multiplyScalar(LID_PACK.metresPerUnit));
    aim.add(seen(aims, index[i] ?? 0).divideScalar(LID_PACK.taut.way * index.length));
  }
  for (const skin of fenders) for (const corner of skin.index) {
    now.expandByPoint(from(skin.place, corner));
    aimed.add(from(skin.way, corner).divideScalar(index.length));
  }
  assert.ok(box.min.distanceTo(now.min) < 1e-3 && box.max.distanceTo(now.max) < 1e-3 && aim.distanceTo(aimed) < 1e-3, 'bake the lids again');
});

test('no face of a fender looks inwards', () => {
  for (const skin of fenders) {
    const spot = (list: readonly number[], i: number): THREE.Vector3 => new THREE.Vector3(list[i * 3], list[i * 3 + 1], list[i * 3 + 2]);
    for (let i = 0; i < skin.index.length; i += 3) {
      const [a = 0, b = 0, c = 0] = skin.index.slice(i, i + 3), over = spot(skin.place, b).sub(spot(skin.place, a)).cross(spot(skin.place, c).sub(spot(skin.place, a)));
      assert.ok(over.length() < 1e-6 || over.dot(spot(skin.way, a)) > 0);
    }
  }
});

test('the upper edge of every visor lies on the body and never over a groove', async () => {
  for (const car of CARS) {
    const { Visor: plan } = openingsFor(fitOf(car)), [left, right] = plan?.outline ?? [];
    assert.ok(plan && left && right, car);
    const { ground } = cutSkin(cutFrom(await bodyOf(car)), plan), top = envelope(ground, plan);
    for (const share of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const u = left[0] + (right[0] - left[0]) * share, v = left[1] - LID_BAKE.grown * 2, deep = top(u, v) - ground.at(u, v);
      assert.ok(deep < EDGE, `${car}: ${deep} m below the lid`);
    }
  }
});

test('the folded machine lies within the body of every rival', async () => {
  for (const car of FLEET.map(({ id }) => id)) {
    const box = new THREE.Box3(), spot = new THREE.Vector3(), fit = fitOf(car), pose = freshPose(), { shapes } = craftModel(light, pack, car), out = new Map<string, number>();
    for (const { place } of cutFrom(await bodyOf(car))) for (let i = 0; i < place.length; i += 3) box.expandByPoint(spot.set(place[i] ?? 0, place[i + 1] ?? 0, place[i + 2] ?? 0));
    poseCraft(JUST, 0, LEVEL, pose);
    if (fit) shiftCraft(pose, craftShifts(fit));
    for (const shape of shapes.values()) {
      const place = shape.getAttribute('position'), bone = shape.getAttribute('skinIndex');
      for (let i = 0; i < place.count; i++) {
        const slot = bone.getX(i), node = CRAFT_NODES[slot];
        if (!node || pose[slot * MATRIX + 15] !== 1) continue;
        const far = box.distanceToPoint(spot.fromBufferAttribute(place, i).applyMatrix4(new THREE.Matrix4().fromArray(pose, slot * MATRIX)));
        if (far > SLACK) out.set(node.name, Math.max(out.get(node.name) ?? 0, far));
      }
    }
    assert.deepEqual([...out], [], car);
  }
});

test('every dark part in the file still has a tone of its car, and a tone too bright for a byte is refused', async () => {
  for (const car of CARS) {
    const looks = [...(await bodyOf(car)).looks.values()].map(({ tone }) => tone), tones = new Set([LID_BAKE.rib[0], LID_BAKE.depth[0], ...looks].map((tone) => Math.round(tone * LID_PACK.tone)));
    let parts = 0;
    for (const finish of pack.note.cars[car]?.finishes ?? []) {
      const tags = pack.part(`${car}-${finish}-tag`);
      for (let i = 0; i < tags.length; i += 4) {
        if (tags[i + 1] !== CRAFT_KIND.plain && tags[i + 1] !== CRAFT_KIND.steel) continue;
        parts++;
        assert.ok(tones.has(tags[i + 2] ?? -1), `${car} ${finish}: ${tags[i + 2]}`);
      }
    }
    assert.ok(parts > 0, car);
  }
  assert.equal(byteOf(0.255, LID_PACK.tone), LID_BAKE.byte);
  assert.throws(() => byteOf(0.5, LID_PACK.tone));
});

test('our own doors and visor wear the livery and everything dark on them has the look of the car', async () => {
  const body = await bodyOf(CRAFT_KIT.own), { pieces } = cutLids(body, undefined, GRAINS.own), seen = ({ place, index }: Sheet): number => {
    let sum = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [[ax, ay], [bx, by], [cx, cy]] = [0, 1, 2].map((k) => [place[(index[i + k] ?? 0) * 3] ?? 0, place[(index[i + k] ?? 0) * 3 + 1] ?? 0]) as unknown as readonly [readonly [number, number], readonly [number, number], readonly [number, number]];
      sum += Math.max(0, (by - ay) * (cx - ax) - (bx - ax) * (cy - ay)) / 2;
    }
    return sum;
  };
  for (const [node, least] of [['TailDoorL', 0.025], ['TailDoorR', 0.025], ['Visor', 0.1]] as const) {
    const painted = pieces.filter((piece) => piece.node === node && piece.finish === 'Paint').reduce((sum, { sheet }) => sum + seen(sheet), 0);
    assert.ok(painted > least, `${node}: ${painted} m2 of paint`);
  }
  const tones = new Set([...body.looks.values()].map(({ tone }) => tone));
  for (const { kind, dark: [tone] } of pieces) if ((kind === CRAFT_KIND.plain || kind === CRAFT_KIND.steel) && tone !== LID_BAKE.rib[0] && tone !== LID_BAKE.depth[0]) assert.ok(tones.has(tone), `${tone}`);
});
