import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { seededRandom } from '../random.ts';
import { archFloor, archPoint, FRONT, frontStone, stoneAngles } from './front-stone.ts';
import { atMouth, mouths } from './mouth.ts';
import { TUNNEL } from './tunnel.ts';

const ends = mouths(buildTrack(MIRAGE_COAST)), fronts = ends.map((mouth) => ({ mouth, stone: frontStone(mouth) }));

function places({ mouth, stone }: (typeof fronts)[number]): (readonly [number, number, number])[] {
  const position = stone.getAttribute('position');
  return Array.from({ length: position.count }, (_, i) => atMouth(mouth, position.getX(i), position.getY(i), position.getZ(i)));
}

test('both fronts show their outer face, whichever way they look', () => {
  for (const { mouth, stone } of fronts) {
    const position = stone.getAttribute('position'), normal = stone.getAttribute('normal'), index = stone.getIndex(), triangle = new THREE.Triangle(), face = new THREE.Vector3(), said = new THREE.Vector3(), out = new THREE.Vector3(mouth.out[0], 0, mouth.out[1]);
    let ahead = 0, behind = 0;
    for (let i = 0; i < (index?.count ?? 0); i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => index?.getX(i + k) ?? 0) as [number, number, number];
      triangle.setFromAttributeAndIndices(position, a, b, c);
      if (triangle.getArea() < 1e-6) continue;
      triangle.getNormal(face);
      assert.ok(face.dot(said.fromBufferAttribute(normal, a)) > 0.9, `${mouth.station} triangle ${i / 3}`);
      const facing = face.dot(out);
      if (facing > 0.9) ahead += triangle.getArea();
      if (facing < -0.1) behind += triangle.getArea();
    }
    assert.ok(ahead > 200 && behind < 0.1, `${ahead} ${behind}`);
  }
});

test('nothing of the front stands where a car can drive', () => {
  for (const front of fronts) for (const [s, y] of places(front)) {
    if (Math.abs(s) < WIDTH.wall - 0.11) assert.ok(y > TUNNEL.bandTop + TUNNEL.rise * Math.sqrt(Math.max(0, 1 - (s / TUNNEL.wall) ** 2)) - 0.4, `${s} ${y}`);
  }
});

test('the front is a modest wall above the arch, with its wings lower on both sides', () => {
  for (const front of fronts) {
    const all = places(front), top = Math.max(...all.map(([, y]) => y)), crown = TUNNEL.bandTop + TUNNEL.rise, high = (from: number, to: number, side: number): number => Math.max(...all.filter(([s]) => s * side > from && s * side < to).map(([, y]) => y));
    assert.ok(top - crown > 4 && top - crown < 6, String(top - crown));
    for (const side of [1, -1]) assert.ok(high(14, 17, side) > high(17.5, 19.3, side) && high(17.5, 19.3, side) > high(20.5, 23, side), String(side));
    assert.ok(all.every(([s, , out]) => Math.abs(s) < 23.2 && out < 2.6 && (out > -0.3 || s * front.mouth.sea > FRONT.returns.s - 1)));
  }
});

test('every stone knows the ledge above it', () => {
  for (const { stone } of fronts) {
    const wall = stone.getAttribute('aWall');
    assert.equal(wall.itemSize, 4);
    for (let i = 0; i < wall.count; i++) assert.ok(wall.getW(i) > wall.getY(i) - 1e-3, `${wall.getX(i)} ${wall.getY(i)} ${wall.getW(i)}`);
  }
});

test('the wedge stones share the arch evenly, with a wider keystone in the middle', () => {
  const angles = stoneAngles(seededRandom(3)), wide = angles.slice(1).map((angle, i) => {
    const a = archPoint(angles[i] ?? 0, 0.5), b = archPoint(angle, 0.5);
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  });
  const { stones, uneven } = FRONT.ring, middle = (stones - 1) / 2, plain = wide.filter((_, i) => i !== middle);
  assert.equal(wide.length, stones);
  assert.equal(angles[0], 0);
  assert.equal(angles[stones], Math.PI);
  assert.ok(Math.max(...plain) / Math.min(...plain) < (1 + uneven) / (1 - uneven) * 1.05);
  assert.ok((wide[middle] ?? 0) > Math.max(...plain));
  assert.ok(Math.abs((angles[middle] ?? 0) + (angles[middle + 1] ?? 0) - Math.PI) < 0.03);
});

test('the wall behind the ring starts on the curve of the arch', () => {
  const floor = archFloor(0.5);
  for (const angle of [0.2, 0.7, 1.3, Math.PI / 2, 2.2]) {
    const [s, y] = archPoint(angle, 0.5);
    assert.ok(Math.abs(floor(s) - y) < 0.02, `${angle} ${floor(s)} ${y}`);
  }
  assert.equal(floor(TUNNEL.wall + 0.6), -Infinity);
});
