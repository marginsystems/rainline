import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BOAT_CODES, BOAT_PARTS, BOAT_SORTS, launchShape, LEISURE, leisureShape, yachtShape } from './boat-shapes.ts';
import { HULLS } from './hull-map.ts';

const SHAPES = { yacht: yachtShape(), launch: launchShape() } as const, MOST = 1200;

function eachFace(shape: THREE.BufferGeometry, visit: (corners: readonly [number, number, number], face: THREE.Vector3) => void): void {
  const places = shape.getAttribute('position'), index = shape.getIndex(), triangle = new THREE.Triangle(), face = new THREE.Vector3();
  assert.ok(index);
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
    triangle.setFromAttributeAndIndices(places, ...corners);
    visit(corners, triangle.getNormal(face));
  }
}

test('the new boats are light and hold whole numbers only', () => {
  for (const [name, shape] of Object.entries(SHAPES)) {
    assert.ok((shape.getIndex()?.count ?? 0) / 3 < MOST, `${name} ${(shape.getIndex()?.count ?? 0) / 3}`);
    for (const list of Object.values(shape.attributes)) for (let i = 0; i < list.count * list.itemSize; i++) assert.ok(Number.isFinite(list.array[i]), name);
    assert.equal(shape.getAttribute('_fit').itemSize, 4);
    assert.equal(shape.getAttribute('_shade').itemSize, 4);
  }
});

test('every face of a boat looks the way its normal says', () => {
  const way = new THREE.Vector3();
  for (const [name, shape] of Object.entries(SHAPES)) {
    const normals = shape.getAttribute('normal');
    let wrong = 0, all = 0;
    eachFace(shape, ([a], face) => {
      all++;
      if (face.dot(way.fromBufferAttribute(normals, a)) < 0) wrong++;
    });
    assert.ok(wrong < all * 0.01, `${name} ${wrong} of ${all}`);
  }
});

test('one mesh holds the parts of several boats, and a face belongs to one of them', () => {
  const sorts = Object.values(BOAT_SORTS), parts = Object.values(BOAT_PARTS), codes = [0, ...Object.values(BOAT_CODES)];
  for (const shape of Object.values(SHAPES)) {
    const fit = shape.getAttribute('_fit'), shade = shape.getAttribute('_shade'), seen = new Set<number>();
    eachFace(shape, (corners) => {
      assert.equal(new Set(corners.map((i) => fit.getW(i))).size, 1);
      assert.equal(new Set(corners.map((i) => fit.getX(i))).size, 1);
      seen.add(fit.getW(corners[0]));
      assert.ok(sorts.some((sort) => sort === fit.getW(corners[0])) && parts.some((part) => part === fit.getX(corners[0])));
      assert.ok(codes.some((code) => Math.abs(code - shade.getW(corners[0])) < 0.01));
    });
    for (const sort of [BOAT_SORTS.first, BOAT_SORTS.second, BOAT_SORTS.tender]) assert.ok(seen.has(sort), String(sort));
  }
});

test('the merged shape shows one boat at a time, with its tender only when it has one', () => {
  const merged = leisureShape(), fit = merged.getAttribute('_fit'), { yacht, launch, near, both } = LEISURE;
  const shown = (sort: number, tender: number): number => Array.from({ length: fit.count }, (_, i) => fit.getW(i)).filter((code) => Math.abs(code - sort) < (code % 1 > near ? both : near) || Math.abs(code - tender) < near).length;
  const [atAnchor, underSail, motor, rowing] = [shown(yacht.first, 0), shown(yacht.second, 0), shown(launch.first, 0), shown(launch.second, 0)] as const;
  assert.equal(fit.count, SHAPES.yacht.getAttribute('position').count + SHAPES.launch.getAttribute('position').count);
  assert.ok(underSail > atAnchor && rowing < motor && rowing > 0 && atAnchor < SHAPES.yacht.getAttribute('position').count && motor < SHAPES.launch.getAttribute('position').count);
  assert.ok(shown(yacht.first, yacht.tender) > atAnchor && shown(launch.first, launch.tender) > motor);
  assert.equal(shown(yacht.first, 0) + shown(yacht.second, 0) + shown(launch.first, 0) + shown(launch.second, 0) + shown(9, yacht.tender) + shown(9, launch.tender) - fit.count, Array.from({ length: fit.count }, (_, i) => fit.getW(i)).filter((code) => code % 1 > near).length);
});

test('the yacht carries a tall mast, the launch a broad hull, and both swim as deep as their outline', () => {
  const boxes = { yacht: new THREE.Box3(), launch: new THREE.Box3() };
  for (const name of ['yacht', 'launch'] as const) {
    const box = boxes[name].setFromBufferAttribute(SHAPES[name].getAttribute('position') as THREE.BufferAttribute), rows = HULLS[name];
    assert.ok(box.min.y < -0.4 && box.max.z > (rows.at(-1)?.[0] ?? 0) && box.min.z < (rows[0]?.[0] ?? 0));
    assert.ok(Math.max(...rows.map(([, , deck]) => deck)) <= box.max.x + 0.05, name);
  }
  assert.ok(boxes.yacht.max.y > 14 && boxes.launch.max.y > 4 && boxes.launch.max.y < 8 && boxes.launch.max.x > boxes.yacht.max.x);
});
