import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { courseHeight, STATION } from '../../../sim/mirage/course.ts';
import { HUMP, humpFull } from '../../../sim/mirage/hump.ts';
import { locate } from '../../../sim/track.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { GROUND } from './ground.ts';
import { dashesIn, HUMP_DECK, humpBlocks, planHump } from './hump-plan.ts';
import { paintOf, roadOf } from './road-patch.ts';

const { track } = BAKE_WORLD, first = STATION.shoreFrom - track.length, { blocks, parts, paint } = planHump(track, { cast: new THREE.MeshStandardMaterial(), steel: new THREE.MeshStandardMaterial() }, first);
const partNamed = (name: string): THREE.BufferGeometry => {
  const found = parts.find(({ mesh }) => mesh.name === name);
  assert.ok(found, name);
  return found.mesh.geometry;
};

test('the slabs lie side by side from the foot to the far foot', () => {
  assert.equal(blocks.length, 36);
  assert.equal(blocks[0]?.from, HUMP.from);
  assert.equal(blocks.at(-1)?.to, HUMP.to);
  blocks.slice(1).forEach(({ from }, i) => assert.equal(from, blocks[i]?.to));
  assert.deepEqual(humpBlocks(), blocks);
});

test('raised, the tarmac lies exactly where the car drives', () => {
  const geometry = partNamed('hump-road'), position = geometry.getAttribute('position'), marks = geometry.getAttribute('aStation');
  for (let k = 0; k < position.count; k++) {
    const station = marks.getX(k);
    assert.ok(Math.abs(position.getY(k) - courseHeight(station, 0, 0) - humpFull(station)) < 0.001, `${station}`);
  }
});

test('no triangle bridges the gap between two slabs, and all of them face up', () => {
  const geometry = partNamed('hump-road'), position = geometry.getAttribute('position'), marks = geometry.getAttribute('aStation'), index = geometry.getIndex(), [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  assert.ok(index);
  assert.equal(index.count, blocks.length * (HUMP_DECK.rows - 1) * 12 * 6);
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)], stations = corners.map((k) => marks.getX(k)), block = blocks.findIndex(({ from, to }) => Math.min(...stations) > from && Math.max(...stations) < to);
    assert.ok(block >= 0, `${stations.join(' ')}`);
    a.fromBufferAttribute(position, corners[0] ?? 0);
    assert.ok(b.fromBufferAttribute(position, corners[1] ?? 0).sub(a).cross(c.fromBufferAttribute(position, corners[2] ?? 0).sub(a)).y > 0);
  }
});

test('the lines on the slabs lie over the lines of the road, dash by dash', () => {
  const old = paintOf(track);
  assert.ok(old && paint);
  assert.equal(paint.material, old.material);
  assert.equal(paint.layers.mask, old.layers.mask);
  const here = paint.geometry.getAttribute('position'), there = old.geometry.getAttribute('position'), marks = old.geometry.getAttribute('aStation'), dashes = old.geometry.getAttribute('uv'), painted: [number, number][] = [];
  for (let k = 0; k < marks.count; k++) if (marks.getX(k) > HUMP.from - 20 && marks.getX(k) < HUMP.to + 20) painted.push([there.getX(k), there.getZ(k)]);
  for (let k = 0; k < here.count; k++) {
    const away = painted.reduce((least, [x, z]) => Math.min(least, Math.hypot(x - here.getX(k), z - here.getZ(k))), Infinity);
    assert.ok(away < GROUND.step / 2 + 0.6, `${away}`);
  }
  assert.ok(dashes.count > 0);
  let long = 0;
  for (const block of blocks) for (const { start, end } of dashesIn(block, first)) long += end - start;
  assert.ok(Math.abs(long / (HUMP.to - HUMP.from) - GROUND.dash[0] / GROUND.dash[1]) < 0.03, `${long}`);
});

test('a dash cut by a joint keeps its round ends only where it really ends', () => {
  const cuts = blocks.flatMap((block) => dashesIn(block, first)), whole = cuts.filter(({ cut }) => !cut[0]).length;
  assert.equal(whole, cuts.filter(({ cut }) => !cut[1]).length);
  assert.ok(cuts.some(({ cut }) => cut[0]) && cuts.some(({ cut }) => cut[1]));
});

test('concrete and steel stay under the tarmac and inside the walls', () => {
  assert.ok(roadOf(track));
  for (const name of ['hump-pillars', 'hump-steel']) {
    const geometry = partNamed(name), position = geometry.getAttribute('position');
    for (const attribute of ['color', 'aPlate', 'aMember', 'aLock', 'normal']) assert.equal(geometry.getAttribute(attribute).count, position.count, `${name} ${attribute}`);
    for (let k = 0; k < position.count; k += 5) {
      const { lateral } = locate(track, position.getX(k), position.getZ(k), null);
      assert.ok(Math.abs(lateral) < 12.85, `${name} at ${lateral}`);
    }
  }
});
