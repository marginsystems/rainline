import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTrack, MIDNIGHT_LOOP } from '../../sim/track.ts';
import { planCircuitBuildings } from './circuit-buildings.ts';
import { circuitLots } from './circuit-lots.ts';
import { planSkyline } from './skyline.ts';

const track = buildTrack(MIDNIGHT_LOOP);
const lots = circuitLots(planSkyline(track).streetBlocks);
const plan = planCircuitBuildings(lots.remaining);

test('the circuit adds recessed glazing and separate interiors under the upper floors', () => {
  assert.deepEqual(plan, planCircuitBuildings(lots.remaining));
  assert.equal(plan.upper.length, lots.remaining.length);
  assert.ok(plan.pieces.brick.length > 0 && plan.pieces.concrete.length > 0);
  for (const [index, upper] of plan.upper.entries()) {
    const original = lots.remaining[index];
    assert.ok(original);
    assert.ok(upper.base > 4);
    assert.equal(upper.base + upper.height, original.height);
    assert.ok(upper.width < original.width && upper.depth < original.depth);
    const localZ = (x: number, z: number) => (x - original.x) * Math.sin(original.yaw) + (z - original.z) * Math.cos(original.yaw);
    const localX = (x: number, z: number) => (x - original.x) * Math.cos(original.yaw) - (z - original.z) * Math.sin(original.yaw);
    const panes = plan.pieces.glass.filter(({ x, y, z }) => y < upper.base && Math.abs(localX(x, z)) < original.width / 2 && Math.abs(localZ(x, z)) < original.depth / 2);
    assert.ok(panes.length >= 1);
    for (const pane of panes) {
      const interior = [...plan.pieces.litRoom, ...plan.pieces.room].find(({ x, z }) =>
        Math.abs(localX(pane.x, pane.z) - localX(x, z)) < 1e-6 && localZ(pane.x, pane.z) - localZ(x, z) > 1
        && localZ(x, z) >= 0);
      assert.ok(interior, 'each pane has a recessed interior');
    }
  }
});

test('new architectural details fit entirely within the lots left behind the barriers', () => {
  for (const piece of Object.values(plan.pieces).flat()) {
    const cos = Math.cos(piece.yaw), sin = Math.sin(piece.yaw);
    const owner = lots.remaining.find((lot) => {
      if (lot.yaw !== piece.yaw) return false;
      const dx = piece.x - lot.x, dz = piece.z - lot.z;
      return Math.abs(dx * cos - dz * sin) + piece.size[0] / 2 <= lot.width / 2 + 1e-6
        && Math.abs(dx * sin + dz * cos) + piece.size[2] / 2 <= lot.depth / 2 + 1e-6;
    });
    assert.ok(owner);
  }
});

test('masonry components meet without sharing an overlapping front face', () => {
  const tolerance = 1e-6;
  const masonry = [...plan.pieces.concrete, ...plan.pieces.brick];
  for (const lot of lots.remaining) {
    const cosine = Math.cos(lot.yaw);
    const sine = Math.sin(lot.yaw);
    const faces = masonry.flatMap((piece) => {
      if (piece.yaw !== lot.yaw) return [];
      const dx = piece.x - lot.x, dz = piece.z - lot.z;
      const x = dx * cosine - dz * sine, z = dx * sine + dz * cosine;
      if (Math.abs(x) > lot.width / 2 || Math.abs(z) > lot.depth / 2) return [];
      const [width, height, depth] = piece.size;
      return [{ left: x - width / 2, right: x + width / 2, lower: piece.y - height / 2, upper: piece.y + height / 2, front: z + depth / 2 }];
    });
    for (const [index, a] of faces.entries()) {
      for (const b of faces.slice(index + 1)) {
        if (Math.abs(a.front - b.front) >= tolerance) continue;
        const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const height = Math.min(a.upper, b.upper) - Math.max(a.lower, b.lower);
        assert.ok(width <= tolerance || height <= tolerance, 'overlapping façade pieces have coplanar surfaces');
      }
    }
  }
});

test('upper glass balustrades have continuous metal handrails', () => {
  const rails = plan.pieces.glass.filter(piece => piece.size[1] === 1);
  assert.ok(rails.length > 0);
  for (const r of rails) {
    assert.ok(plan.pieces.metal.some(m => m.yaw === r.yaw && Math.abs(m.y - r.y - 0.5) < 1e-6
      && Math.hypot(m.x - r.x, m.z - r.z) <= m.size[0] / 2));
  }
});
