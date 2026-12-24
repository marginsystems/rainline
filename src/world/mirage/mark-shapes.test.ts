import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arcade, archHeight, block, GLYPHS, lettering, MARK_KIND, sweep, wordWidth, type Flat, type MarkFrame, type Opening, type Paint } from './mark-shapes.ts';
import { Solid, type Triple } from './solid.ts';
import { standAt } from './tower.ts';

const YAW = 0.7, PAINT: Paint = { kind: MARK_KIND.stone, colour: [0.5, 0.5, 0.5], foot: 3, flood: 1, warm: 0.5 };
const frameOf = (yaw: number): MarkFrame => ({ solid: new Solid(), stand: standAt(0, 0, yaw), key: [Math.sin(yaw), Math.cos(yaw)] });

interface Corner { readonly place: Triple; readonly way: Triple }

function triangles({ positions, normals, count }: Solid): Corner[][] {
  const three = (list: readonly number[], i: number): Triple => [list[i * 3] ?? 0, list[i * 3 + 1] ?? 0, list[i * 3 + 2] ?? 0], corner = (i: number): Corner => ({ place: three(positions, i), way: three(normals, i) });
  return Array.from({ length: count / 3 }, (_, i) => [corner(i * 3), corner(i * 3 + 1), corner(i * 3 + 2)]);
}

const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function turnedAway([a, b, c]: readonly Corner[]): Triple {
  if (!a || !b || !c) return [0, 0, 0];
  const u = b.place.map((v, k) => v - (a.place[k] ?? 0)), v = c.place.map((value, k) => value - (a.place[k] ?? 0)), [ux = 0, uy = 0, uz = 0] = u, [vx = 0, vy = 0, vz = 0] = v;
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

test('every side of a block, a drum and a roof looks outward, in its corners and in its normals', () => {
  const shapes: ((frame: MarkFrame) => void)[] = [
    (frame) => block(frame, [0, 5, 0], [4, 6, 2], PAINT),
    (frame) => sweep(frame, [[3, 2], [3, 8]], PAINT),
    (frame) => sweep(frame, [[4, 2], [3, 6], [1, 8], [0.1, 9]], PAINT),
    (frame) => sweep(frame, [[4, 2], [0.1, 9]], PAINT, 8, 8, false),
  ];
  for (const [i, draw] of shapes.entries()) {
    const frame = frameOf(YAW);
    draw(frame);
    assert.ok(frame.solid.count > 0 && frame.solid.count % 3 === 0);
    for (const corners of triangles(frame.solid)) {
      const middle: Triple = [0, 1, 2].map((k) => corners.reduce((sum, { place }) => sum + (place[k] ?? 0) / 3, 0)) as [number, number, number], out: Triple = [middle[0], middle[1] - 5, middle[2]], away = turnedAway(corners);
      assert.ok(dot(away, out) > 0, `shape ${i}`);
      for (const { way } of corners) assert.ok(dot(way, away) > 0 && Math.abs(Math.hypot(...way) - 1) < 1e-6, `shape ${i}`);
    }
  }
});

test('an arcade keeps its arches open and its wall closed on all four sides', () => {
  const openings: Opening[] = [{ at: -1.5, wide: 1.8, spring: 6 }, { at: 1.5, wide: 1.8, spring: 6 }], half = 4, inside = ([px, py]: Flat, corners: readonly Flat[]): boolean => {
    const turns = corners.map(([x, y], i) => {
      const [nx, ny] = corners[(i + 1) % corners.length] ?? [x, y];
      return (nx - x) * (py - y) - (ny - y) * (px - x);
    });
    return turns.every((turn) => turn > 1e-9) || turns.every((turn) => turn < -1e-9);
  };
  for (const quarter of [0, 1, 2, 3]) {
    const frame = frameOf(0), [along, wall] = quarter % 2 === 0 ? [0, 2] as const : [2, 0] as const;
    arcade(frame, quarter, half, [2, 9], openings, 3, 0.8, PAINT);
    const faces = triangles(frame.solid).filter((corners) => corners.every(({ place }) => Math.abs(Math.abs(place[wall]) - half) < 1e-9)).map((corners) => corners.map(({ place }): Flat => [place[along], place[1]]));
    const closed = (spot: Flat): boolean => faces.some((corners) => inside(spot, corners) || inside([-spot[0], spot[1]], corners));
    assert.ok(faces.length > 20);
    assert.ok(!closed([1.51, 5.03]) && !closed([1.1, 3.31]), `side ${quarter} is walled up`);
    assert.ok(closed([0.07, 5.03]) && closed([3.3, 4.17]) && closed([1.53, 8.41]) && closed([1.42, 2.37]), `side ${quarter} has a hole`);
  }
});

test('an arch is round and as high as it is half wide', () => {
  const opening: Opening = { at: 0, wide: 2, spring: 5 };
  assert.deepEqual([archHeight(0, opening), archHeight(1, opening), archHeight(-1, opening)], [6, 5, 5]);
});

test('the letters of a word stand in order, apart, upright and turned to the reader', () => {
  const frame = frameOf(0), box = { middle: 2, low: 10, tall: 3, gap: 0.2, out: 0.3, deep: 0.2 }, wide = wordWidth('MAREA', box.gap) * box.tall, centres = lettering(frame, 'MAREA', box, { ...PAINT, flood: 1 }, { ...PAINT, flood: 0 });
  assert.equal(centres.length, 5);
  centres.forEach(([x, y], i) => assert.ok(Math.abs(y - 11.5) < 1e-9 && x > (centres[i - 1]?.[0] ?? -Infinity) + 1.5));
  const { positions, normals, tags, count } = frame.solid, across = Array.from({ length: count }, (_, i) => positions[i * 3] ?? 0), high = Array.from({ length: count }, (_, i) => positions[i * 3 + 1] ?? 0);
  assert.ok(Math.abs(Math.min(...across) - (box.middle - wide / 2)) < 1e-6 && Math.abs(Math.max(...across) - (box.middle + wide / 2)) < 1e-6);
  assert.ok(Math.min(...high) >= box.low - 1e-9 && Math.max(...high) <= box.low + box.tall + 1e-9);
  for (let i = 0; i < count; i++) assert.equal((tags[i * 4 + 1] ?? 0) > 0, (normals[i * 3 + 2] ?? 0) > 0.99, 'only the faces toward the reader are bright');
});

test('every letter fits the width it takes', () => {
  for (const [name, { wide, strokes }] of Object.entries(GLYPHS)) {
    const points = strokes.flat();
    assert.ok(points.every(([x, y]) => x >= 0 && x <= wide + 1e-9 && y >= 0 && y <= 1), name);
    assert.ok(Math.max(...points.map(([x]) => x)) > wide - 1e-9 && Math.min(...points.map(([, y]) => y)) === 0 && Math.max(...points.map(([, y]) => y)) === 1, name);
  }
});
