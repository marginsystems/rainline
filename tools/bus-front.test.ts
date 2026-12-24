import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TRAFFIC_LAMPS } from '../src/world/traffic-lamps.ts';
import { busFront, fitFront, FRONT } from './bus-front.ts';
import { openModel } from './parcels.ts';

const file = readFileSync('public/models/traffic/bus.glb');

test('the front is made of whole faces that look forward or outward', () => {
  const { points, normals, colours, index } = busFront();
  assert.ok(points.every(Number.isFinite) && normals.every(Number.isFinite) && points.length === normals.length && points.length === colours.length);
  assert.ok(index.length / 3 < 3000 && index.every((at) => at < points.length / 3));
  for (let i = 0; i < normals.length; i += 3) assert.ok(Math.abs(Math.hypot(normals[i] ?? 0, normals[i + 1] ?? 0, normals[i + 2] ?? 0) - 1) < 1e-6);
});

test('the shipped bus wears its front once and stays within six draw calls', () => {
  assert.equal(fitFront(file), file);
  const { head: { materials = [], meshes, accessors } } = openModel(file), parts = meshes.flatMap(({ primitives }) => primitives), own = materials.findIndex((material) => 'name' in material && material.name === FRONT.material.name);
  const front = parts.filter((part) => 'material' in part && part.material === own);
  assert.ok(own >= 0 && materials.length <= 6 && parts.length <= 6 && front.length === 1);
  assert.equal(accessors[front[0]?.indices ?? -1]?.count, busFront().index.length);
});

test('the front stays at the front of the bus', () => {
  const { points } = busFront(), edge = (axis: number, pick: (...values: number[]) => number): number => points.reduce((best, value, i) => (i % 3 === axis ? pick(best, value) : best), points[axis] ?? 0);
  assert.ok(edge(0, Math.min) > -1.2 && edge(0, Math.max) < 1.12 && edge(1, Math.min) > 0.3 && edge(1, Math.max) < 2.51 && edge(2, Math.min) > 4.6 && edge(2, Math.max) < 5.24);
});

test('the glow of the bus sits on its lamps', () => {
  const [x, y, z] = TRAFFIC_LAMPS.bus.head, { centres, y: lampY, middle } = FRONT.lamps;
  assert.ok(x > centres[0] && x < centres[1] && Math.abs(y - lampY) < 0.02 && z > middle[1] && z < middle[1] + 0.08);
});
