import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { seededRandom } from '../random.ts';
import { coursesOf, dealt, layStones, Masonry, mirrored, mitres, patchOf, slice, STONE_SHEET, type Pair, type Patch } from './masonry.ts';
import type { Triple } from './solid.ts';

const whole: Patch = { u: [0, 1], v: [0, 1] }, grey: Triple = [0.5, 0.5, 0.5], close = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

function facings(stone: Masonry): { readonly middle: THREE.Vector3; readonly way: THREE.Vector3; readonly said: THREE.Vector3; readonly area: number }[] {
  const geometry = stone.geometry(), position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), index = geometry.getIndex(), triangle = new THREE.Triangle();
  return Array.from({ length: (index?.count ?? 0) / 3 }, (_, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => index?.getX(i * 3 + k) ?? 0) as [number, number, number];
    triangle.setFromAttributeAndIndices(position, a, b, c);
    return { middle: triangle.getMidpoint(new THREE.Vector3()), way: triangle.getNormal(new THREE.Vector3()), said: new THREE.Vector3().fromBufferAttribute(normal, a), area: triangle.getArea() };
  });
}

test('every part of a block looks away from its middle and says so in its normals', () => {
  const stone = new Masonry();
  stone.block([[0, 0], [1, 0], [1, 0.5], [0, 0.5]], { front: 0.4, deep: 0.4, bevel: 0.05, sides: [0, 1, 2, 3] }, whole, grey);
  const middle = new THREE.Vector3(0.5, 0.25, 0.2), faces = facings(stone);
  assert.equal(faces.length, 18);
  for (const face of faces) {
    assert.ok(face.way.dot(face.said) > 0.999);
    assert.ok(face.way.dot(face.middle.clone().sub(middle)) > 0);
  }
  const front = faces.filter(({ way }) => way.z > 0.999).reduce((sum, { area }) => sum + area, 0);
  assert.ok(close(front, 0.9 * 0.4), String(front));
});

test('a course wall fills its height exactly and never repeats a row at once', () => {
  const random = seededRandom(5), courses = coursesOf(0.9, 11, random);
  assert.ok(close(courses[0]?.low ?? 0, 0.9) && close(courses[courses.length - 1]?.high ?? 0, 11));
  courses.slice(1).forEach((course, i) => {
    assert.ok(close(course.low, courses[i]?.high ?? NaN));
    assert.notDeepEqual(course.row, courses[i]?.row);
  });
  for (const { low, high } of courses) assert.ok(high - low > 0.3 && high - low < 0.56, String(high - low));
});

test('stones lie side by side over the whole length, each with its own piece of the sheet', () => {
  const random = seededRandom(4), course = coursesOf(0, 3, random)[2];
  assert.ok(course);
  for (const long of [0.7, 3.3, 24]) {
    const laid = layStones(course.stones, long, random);
    assert.equal(laid[0]?.from, 0);
    assert.ok(close(laid[laid.length - 1]?.to ?? 0, long));
    laid.slice(1).forEach((stone, i) => {
      assert.equal(stone.from, laid[i]?.to);
      assert.ok(stone.to > stone.from);
    });
    for (const { from, to, u } of laid.slice(1, -1)) {
      const painted = Math.abs(u[1] - u[0]) * STONE_SHEET.metres;
      assert.ok(Math.abs(painted / (to - from) - 1) < 0.12, `${painted} ${to - from}`);
    }
  }
});

test('a course ends at its last stone, however the browser rounds its length', () => {
  const course = coursesOf(0, 3, seededRandom(4))[2];
  assert.ok(course);
  for (let i = 0; i < 4000; i++) {
    const long = 0.7 + i * 0.00731, laid = layStones(course.stones, long, seededRandom(i)), nudged = layStones(course.stones, long * (1 + 4e-15), seededRandom(i));
    assert.equal(nudged.length, laid.length, `${long} m`);
    for (const { from, to } of laid) assert.ok(to - from > 0.01, `a sliver at ${from} of ${long} m`);
  }
});

test('a wall stops close to the curve below it and every stone has one tint', () => {
  const stone = new Masonry(), random = seededRandom(2), near = 0.45;
  let shade = 0;
  stone.wall([[-3, 1], [3, 1]], coursesOf(0, 3, random), random, () => [shade += 0.001, 0.5, 0.5], (s) => 2 - Math.abs(s) * 0.5);
  const geometry = stone.geometry(), position = geometry.getAttribute('position'), colour = geometry.getAttribute('color');
  for (let i = 0; i < position.count; i++) assert.ok(position.getY(i) > 2 - Math.abs(position.getX(i)) * 0.5 - near, `${position.getX(i)} ${position.getY(i)}`);
  assert.ok(facings(stone).every(({ way, area }) => area < 1e-6 || way.z > 0.999));
  for (let i = 0; i < colour.count; i += 4) assert.ok([1, 2, 3].every((k) => colour.getX(i) === colour.getX(i + k)));
});

test('mouldings meet at their corners and run the other way round on the far side', () => {
  const path: Pair[] = [[0, 0], [0, 2], [3, 2]], lean = mitres(path);
  assert.deepEqual(lean.map(([s, out]) => [Math.round(s * 1e6) / 1e6 + 0, Math.round(out * 1e6) / 1e6 + 0]), [[-1, 0], [-1, 1], [0, 1]]);
  assert.deepEqual(mirrored(path), [[-3, 2], [-0, 2], [-0, 0]]);
  for (const line of [path, mirrored(path)]) {
    const stone = new Masonry();
    stone.sweep(line, 1, [[0, 0], [0.2, 0.1], [0.2, 0.3], [0, 0.4]], 1, grey, () => whole);
    for (const { way, said } of facings(stone)) assert.ok(way.dot(said) > 0.999);
    assert.ok(facings(stone).some(({ way }) => way.z > 0.99) && facings(stone).some(({ way }) => Math.abs(way.x) > 0.99));
  }
});

test('patches stay inside the sheet and a slice is a part of its patch', () => {
  const random = seededRandom(9);
  for (const cells of [STONE_SHEET.ashlar, STONE_SHEET.half, STONE_SHEET.long, STONE_SHEET.rough]) for (let i = 0; i < 12; i++) {
    const patch = patchOf(cells, random), part = slice(patch, 0.4, random());
    assert.ok(Math.min(...patch.v) >= 0 && Math.max(...patch.v) <= 1 && patch.v[0] < patch.v[1]);
    assert.ok(part.v[0] >= patch.v[0] - 1e-9 && part.v[1] <= patch.v[1] + 1e-9);
    assert.ok(close(part.v[1] - part.v[0], (patch.v[1] - patch.v[0]) * 0.4));
  }
  STONE_SHEET.courses.forEach(({ row, joints }, i) => {
    if (i > 0) assert.equal(row[0], STONE_SHEET.courses[i - 1]?.row[1]);
    const cuts: readonly number[] = joints;
    assert.ok(cuts.every((at, k) => at >= 0 && at < STONE_SHEET.size[0] && at > (cuts[k - 1] ?? -1)));
  });
});

test('dealt pieces come round once before any comes back', () => {
  const next = dealt([1, 2, 3, 4], seededRandom(5));
  for (let round = 0; round < 3; round++) assert.deepEqual([next(), next(), next(), next()].flat().sort(), [1, 2, 3, 4]);
});
