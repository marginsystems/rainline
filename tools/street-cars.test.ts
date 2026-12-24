import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshoptSimplifier } from 'meshoptimizer';
import { islands, lighter, readPieces, shaded, welded, withoutSpecks, writePieces, type Piece } from './street-cars.ts';

await MeshoptSimplifier.ready;

function sheet(name: string, steps: number, place: (u: number, v: number) => readonly [number, number, number], shade = 255): Piece {
  const points: number[] = [], normals: number[] = [], uv: number[] = [], tint: number[] = [], look: number[] = [], index: number[] = [];
  for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) {
    const at = points.length / 3;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      points.push(...place((i + a) / steps, (j + b) / steps));
      normals.push(0, 1, 0);
      uv.push((i + a) / steps, (j + b) / steps);
      tint.push(0.5, 0.5, 0.5, 1);
      look.push(90, 0, shade, 0);
    }
    index.push(at, at + 2, at + 1, at, at + 3, at + 2);
  }
  return { name, points: Float32Array.from(points), normals: Float32Array.from(normals), uv: Float32Array.from(uv), tint: Float32Array.from(tint), look: Uint8Array.from(look), index: Uint32Array.from(index) };
}

const both = (a: Piece, b: Piece): Piece => {
  const shift = a.points.length / 3;
  return { name: a.name, points: Float32Array.from([...a.points, ...b.points]), normals: Float32Array.from([...a.normals, ...b.normals]), uv: Float32Array.from([...a.uv, ...b.uv]), tint: Float32Array.from([...a.tint, ...b.tint]), look: Uint8Array.from([...a.look, ...b.look]), index: Uint32Array.from([...a.index, ...b.index.map((at) => at + shift)]) };
};

test('corners that are the same become one', () => {
  const made = welded(sheet('Body', 4, (u, v) => [u, 0, v]));
  assert.equal(made.points.length / 3, 25);
  assert.equal(made.index.length / 3, 32);
});

test('parts that do not touch are thinned on their own', () => {
  const apart = welded(both(sheet('Trim', 4, (u, v) => [u, 0, v]), sheet('Trim', 4, (u, v) => [u * 0.02, 1, v * 0.02])));
  assert.equal(islands(apart.index, apart.points.length / 3).length, 2);
});

test('a flat sheet gets lighter and keeps its size, a small part beside it survives', () => {
  const whole = welded(both(sheet('Trim', 20, (u, v) => [u, 0, v]), sheet('Trim', 4, (u, v) => [u * 0.02, 1, v * 0.02]))), made = lighter(whole, 200, 0.001), xs = [...made.points].filter((_, i) => i % 3 === 0), ys = [...made.points].filter((_, i) => i % 3 === 1);
  assert.ok(made.index.length / 3 < 200 && made.index.length > 0);
  assert.ok(Math.min(...xs) < 1e-6 && Math.max(...xs) > 1 - 1e-6 && Math.max(...ys) === 1);
});

test('a splinter of a few millimetres goes, a small whole part stays', () => {
  const part = welded(sheet('Trim', 4, (u, v) => [u * 0.004, 1, v * 0.004])), splinter = welded(sheet('Trim', 1, (u, v) => [u * 0.004 + 2, 1, v * 0.004])), wide = welded(sheet('Trim', 1, (u, v) => [u + 4, 1, v]));
  assert.equal(withoutSpecks(both(both(part, splinter), wide)).index.length / 3, 34);
});

test('a floor under a roof is darker than a floor in the open, and glass stays clear', () => {
  const floor = welded(sheet('Trim', 2, (u, v) => [u, 0.5, v])), pane = welded(sheet('Glass', 2, (u, v) => [u, 0.5, v])), open = welded(sheet('Trim', 2, (u, v) => [u + 9, 0.5, v]));
  const roof = welded(sheet('Body', 2, (u, v) => [u * 3 - 1, 0.8, v * 3 - 1])), ghost = welded(sheet('Body', 2, (u, v) => [u * 3 + 8, 0.8, v * 3 - 1], 0));
  shaded([floor, pane, open], [floor, open, roof, ghost]);
  const mean = ({ look }: Piece): number => look.filter((_, i) => i % 4 === 2).reduce((sum, value) => sum + value, 0) / (look.length / 4);
  assert.ok(mean(floor) < 120 && mean(open) > 240 && mean(pane) === 255, `${mean(floor)} ${mean(open)}`);
});

test('what is written reads back the same', () => {
  const before = [welded(sheet('Trim', 3, (u, v) => [u, v, 0])), welded(sheet('Glass', 3, (u, v) => [u, v, 1]))], after = readPieces(writePieces(before));
  assert.deepEqual(after.map(({ name }) => name), ['Trim', 'Glass']);
  after.forEach(({ points, look }, i) => {
    assert.deepEqual([...points], [...before[i]?.points ?? []]);
    assert.deepEqual([...look], [...before[i]?.look ?? []]);
  });
});
