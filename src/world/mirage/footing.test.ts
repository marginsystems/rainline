import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { FOOTING, groundFloors, planFootings } from './footing.ts';
import { LAND } from './ground-plan.ts';
import { Solid } from './solid.ts';
import { raiseMass } from './tower.ts';

const { walls } = planCity(buildTrack(MIRAGE_COAST)), floors = groundFloors(walls), { solid, from, share } = planFootings(walls);
const EDGE_VERTICES = 12;

const middle = (corners: readonly (readonly [number, number])[]): [number, number] => [corners.reduce((sum, [x]) => sum + x, 0) / corners.length, corners.reduce((sum, [, z]) => sum + z, 0) / corners.length];

test('every tower has a ground floor that closes on itself', () => {
  assert.ok(floors.length > 50, String(floors.length));
  for (const { edges } of floors) {
    assert.ok(edges.length >= 4);
    edges.forEach(({ from: [x, z] }, i) => {
      const [endX, endZ] = edges.at(i - 1)?.to ?? [NaN, NaN];
      assert.ok(Math.hypot(endX - x, endZ - z) < 1e-6);
    });
  }
});

test('every tower stands on walls that reach below the sea', () => {
  let at = 0;
  for (const { low, edges } of floors) for (const edge of edges) {
    const heights = Array.from({ length: EDGE_VERTICES }, (_, i) => solid.positions[(at + i) * 3 + 1] ?? NaN);
    assert.equal(Math.max(...heights), low);
    assert.equal(Math.min(...heights), LAND.seaLevel - FOOTING.underSea);
    assert.ok(Number.isFinite(edge.from[0]));
    at += EDGE_VERTICES;
  }
  assert.equal(at, solid.count);
});

test('a footing reaches past its tower on every side, faces outwards and closes on top', () => {
  let at = 0;
  for (const { edges } of floors) {
    const [x, z] = middle(edges.map((edge) => edge.from));
    for (const { from: [ax, az], out } of edges) {
      const wide = ((solid.positions[at * 3] ?? 0) - ax) * out[0] + ((solid.positions[at * 3 + 2] ?? 0) - az) * out[1];
      assert.ok(Math.abs(wide - FOOTING.ledge) < 1e-6, String(wide));
      assert.ok(((solid.positions[at * 3] ?? 0) - x) * (solid.normals[at * 3] ?? 0) + ((solid.positions[at * 3 + 2] ?? 0) - z) * (solid.normals[at * 3 + 2] ?? 0) > 0);
      assert.ok((solid.normals[(at + EDGE_VERTICES / 2) * 3 + 1] ?? 0) > 0.999);
      at += EDGE_VERTICES;
    }
  }
});

test('a footing borrows the light at the foot of its own tower', () => {
  assert.equal(from.length, solid.count);
  assert.equal(share.length, solid.count);
  from.forEach((lender, i) => {
    const away = Math.hypot((walls.positions[lender * 3] ?? 0) - (solid.positions[i * 3] ?? 0), (walls.positions[lender * 3 + 2] ?? 0) - (solid.positions[i * 3 + 2] ?? 0));
    assert.ok(away < FOOTING.ledge * 1.5, `${i} ${away}`);
    assert.equal(walls.positions[lender * 3 + 1], floors.find(({ edges }) => edges.some(({ first, last }) => first === lender || last === lender))?.low);
    assert.equal(share[i], (solid.positions[i * 3 + 1] ?? 0) < 0 ? FOOTING.footShade : 1);
  });
});

test('upper floors and shops get no footing', () => {
  const upper = new Solid();
  raiseMass(upper, { outline: [[0, 0], [10, 0], [10, 10], [0, 10]], low: 5, high: 30, seed: 0.5, style: 'grid', colour: [1, 1, 1] });
  assert.equal(groundFloors(upper).length, 0);
  assert.equal(planFootings(upper).solid.count, 0);
});
