import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { hullHalf, lampHeight, MARK_SHAPES, MARK_ZONES, markBuilder, markShape, type MarkKind } from './sea-mark-shapes.ts';

const KINDS: readonly MarkKind[] = ['can', 'cone', 'cross', 'bead'];

function facesOf(geometry: THREE.BufferGeometry, visit: (way: THREE.Vector3, face: THREE.Vector3, middle: THREE.Vector3, zone: number) => void): number {
  const places = geometry.getAttribute('position'), ways = geometry.getAttribute('normal'), zones = geometry.getAttribute('_zone'), index = geometry.getIndex();
  assert.ok(index);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), way = new THREE.Vector3(), face = new THREE.Vector3(), middle = new THREE.Vector3(), edge = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(places, index.getX(i));
    b.fromBufferAttribute(places, index.getX(i + 1));
    c.fromBufferAttribute(places, index.getX(i + 2));
    way.fromBufferAttribute(ways, index.getX(i));
    face.subVectors(b, a).cross(edge.subVectors(c, a));
    middle.copy(a).add(b).add(c).divideScalar(3);
    visit(way, face, middle, zones.getX(index.getX(i)));
  }
  return index.count / 3;
}

test('every face of a mark looks the way its normal says', () => {
  for (const kind of KINDS) facesOf(markShape(kind), (way, face) => assert.ok(face.lengthSq() > 0 && face.dot(way) > 0, kind));
});

test('a beam has four faces that look away from its middle', () => {
  const build = markBuilder(), away = new THREE.Vector3();
  build.beam(MARK_ZONES.painted, [0, 0, 0], [0, 2, 0], [0.3, 0.02], [1, 0.5]);
  const count = facesOf(build.geometry(), (way, _face, middle) => assert.ok(away.set(middle.x, 0, middle.z).dot(way) > 0));
  assert.equal(count, 8);
});

test('the marks are as tall as real ones, slim, and carry their lamp at the top', () => {
  for (const kind of ['can', 'cone', 'cross'] as const) {
    const geometry = markShape(kind), zones = geometry.getAttribute('_zone'), places = geometry.getAttribute('position');
    geometry.computeBoundingBox();
    const top = geometry.boundingBox?.max.y ?? 0, seen = new Set(Array.from({ length: zones.count }, (_, i) => zones.getX(i)));
    let wide = 0;
    for (let i = 0; i < places.count; i++) if (places.getY(i) > 1.2) wide = Math.max(wide, Math.hypot(places.getX(i), places.getZ(i)));
    assert.ok(top > 4 && top < 6.3, `${kind} ${top}`);
    assert.ok(top / (wide * 2) > 3, `${kind} ${wide}`);
    assert.ok(seen.has(MARK_ZONES.glass) && seen.has(MARK_ZONES.hull) && seen.has(MARK_ZONES.painted));
    assert.ok(lampHeight(kind) < top && lampHeight(kind) > top - 0.3);
  }
});

test('a mark is no traffic cone: sky shows through its foot, below its boards and below its top mark', () => {
  const { tower, boards, tops, deck, cross } = MARK_SHAPES, tall = tower.to - tower.from;
  assert.ok((tower.foot - tower.head) / tall < 0.12);
  assert.ok(boards.from - tower.from > tall * 0.5);
  for (const under of [tops.can[0][1], tops.cone[0][1], cross.middle - cross.half]) assert.ok(under - deck[0][1] > 0.4);
});

test('a float is a ball that swims, with its eye on top', () => {
  const top = Math.max(...MARK_SHAPES.bead.map(([, y]) => y)), low = Math.min(...MARK_SHAPES.bead.map(([, y]) => y));
  assert.ok(low < -0.1 && top > 0.28 && MARK_SHAPES.eye[0][1] < top && Math.abs(hullHalf('bead') - 0.25) < 0.01);
});

test('no strut is thinner than a hand and its thickness travels with it', () => {
  const zones = markShape('can').getAttribute('_zone'), thin = new Set<number>();
  for (let i = 0; i < zones.count; i++) thin.add(Number(zones.getY(i).toFixed(3)));
  const carried = (metres: number): number => Number((metres * MARK_SHAPES.size.can).toFixed(3));
  assert.ok(thin.has(0) && thin.has(carried(MARK_SHAPES.tower.leg)) && thin.has(carried(MARK_SHAPES.tower.rail)));
});

test('a round body is smooth where its outline bends softly and keeps its hard edges', () => {
  const turnsAt = (profile: readonly (readonly [number, number])[]): number => {
    const build = markBuilder(), ways = new Map<string, Set<string>>();
    build.turned(MARK_ZONES.hull, profile, 8);
    const geometry = build.geometry(), places = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
    for (let i = 0; i < places.count; i++) {
      const at = [places.getX(i), places.getY(i), places.getZ(i)].map((value) => value.toFixed(4)).join(' '), known = ways.get(at) ?? new Set<string>();
      ways.set(at, known.add([normals.getX(i), normals.getY(i), normals.getZ(i)].map((value) => (value + 0).toFixed(3)).join(' ')));
    }
    return Math.max(...[...ways.values()].map(({ size }) => size));
  };
  assert.equal(turnsAt([[1, 0], [1.1, 1], [1, 2]]), 1);
  assert.equal(turnsAt([[1, 0], [1, 1], [0.2, 1]]), 2);
});
