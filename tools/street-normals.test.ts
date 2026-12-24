import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Piece } from './street-cars.ts';
import { nearestOn, shadingOf, truer, unfolded } from './street-normals.ts';

type Vec = readonly [number, number, number];

function piece(points: readonly Vec[], normals: readonly Vec[], index: readonly number[]): Piece {
  return {
    name: 'Body', points: Float32Array.from(points.flat()), normals: Float32Array.from(normals.flat()), uv: new Float32Array(points.length * 2),
    tint: new Float32Array(points.length * 4).fill(1), look: new Uint8Array(points.length * 4), index: Uint32Array.from(index),
  };
}

const facing = ({ points, index }: Piece): readonly number[] => Array.from({ length: index.length / 3 }, (_, t) => {
  const [a, b, c] = [0, 1, 2].map((k) => (index[t * 3 + k] ?? 0) * 3) as [number, number, number], at = (i: number, k: number): number => points[i + k] ?? 0;
  return (at(b, 2) - at(a, 2)) * (at(c, 0) - at(a, 0)) - (at(b, 0) - at(a, 0)) * (at(c, 2) - at(a, 2));
});
const areaOf = (made: Piece): number => facing(made).reduce((sum, twice) => sum + twice / 2, 0);

function barrel(steps: number): Piece {
  const points: Vec[] = [], normals: Vec[] = [], index: number[] = [];
  for (let i = 0; i <= steps; i++) for (const z of [0, 0.01]) {
    const turn = i / steps * 0.6 - 0.3;
    points.push([Math.sin(turn), Math.cos(turn), z]);
    normals.push([Math.sin(turn), Math.cos(turn), 0]);
  }
  for (let i = 0; i < steps; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  return piece(points, normals, index);
}

test('the nearest place on a triangle is found inside, at an edge and at a corner', () => {
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0]] as const satisfies readonly Vec[], near = (at: Vec): readonly number[] => nearestOn(at, ...corners).map((share) => Math.round(share * 1000) / 1000);
  assert.deepEqual(near([0.25, 0.25, 3]), [0.5, 0.25, 0.25]);
  assert.deepEqual(near([0.5, -2, 0]), [0.5, 0.5, 0]);
  assert.deepEqual(near([-1, -1, 0]), [1, 0, 0]);
  assert.deepEqual(near([-1, 4, 0]), [0, 0, 1]);
});

test('a triangle that was turned over is laid flat again and leaves no hole', () => {
  const bent = piece([[0, 0, 0], [0, 0, 1], [1, 0, 0], [1, 0, 1], [0.5, 0, 0.1]], Array.from({ length: 5 }, (): Vec => [0, 1, 0]), [0, 1, 2, 2, 1, 3, 0, 2, 4]);
  assert.ok(facing(bent).some((twice) => twice < 0));
  const made = unfolded(bent);
  assert.ok(facing(made).every((twice) => twice > 0), facing(made).join());
  assert.equal(made.index.length / 3, 3);
  assert.ok(Math.abs(areaOf(made) - 0.95) < 1e-6, String(areaOf(made)));
});

test('a part that is meant to face inwards stays as it is', () => {
  const lining = piece([[0, 0, 0], [0, 0, 1], [1, 0, 0]], Array.from({ length: 3 }, (): Vec => [0, -1, 0]), [0, 1, 2]);
  assert.deepEqual([...unfolded(lining).index], [0, 1, 2]);
});

test('a thinned curve takes its shading from the full one', () => {
  const plain = barrel(4), thin = truer({ ...plain, normals: plain.normals.map((_, i) => i % 3 === 1 ? 1 : 0) }, shadingOf(barrel(60)));
  for (let i = 0; i < thin.points.length; i += 3) {
    const [x = 0, y = 0] = [thin.points[i], thin.points[i + 1]], [nx = 0, ny = 0] = [thin.normals[i], thin.normals[i + 1]];
    assert.ok((x * nx + y * ny) / Math.hypot(x, y) > 0.998, `${x} ${nx} ${ny}`);
  }
});

test('a sharp edge splits and a shallow one does not', () => {
  const roof = (drop: number): Piece => piece([[0, 0, 0], [0, 0, 1], [1, 0, 0], [1, 0, 1], [2, -drop, 0], [2, -drop, 1]], Array.from({ length: 6 }, (): Vec => [0, 1, 0]), [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]), none = (): null => null;
  const own = (drop: number): Piece => truer(roof(drop), (_, face) => face);
  assert.equal(own(1).points.length / 3, 8);
  assert.equal(own(0.1).points.length / 3, 6);
  assert.equal(truer(roof(1), none).points.length / 3, 6);
});

test('an empty triangle in the full model does not spoil the shading beside it', () => {
  const whole = barrel(60), at = whole.index[90] ?? 0, spoiled = { ...whole, index: Uint32Array.from([at, at, at, ...whole.index]) }, thin = truer(barrel(4), shadingOf(spoiled));
  assert.ok(thin.normals.every((value) => Number.isFinite(value)));
});
