import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sceneryCellKey, sceneryViewDistance } from '../scenery-models.ts';
import { bushPlacements, bushShadow } from './beachfront.ts';
import { shadowCells } from './shadow-decals.ts';

test('shadow decals hide with the scenery LOD of their own model and cell', () => {
  const plants = Array.from({ length: 40 }, (_, i) => ({ x: i * 23.7 - 400, y: 1, z: (i % 7) * 31.3 - 90, size: [1.2, 1, 1.1] as [number, number, number], yaw: i * 0.4 }));
  const placed = bushPlacements(plants).map((placement) => ({ placement, shadow: bushShadow(placement) }));
  const cells = shadowCells(placed);
  assert.equal(cells.reduce((sum, cell) => sum + cell.members.length, 0), placed.length);
  for (const cell of cells) {
    const first = cell.members[0]?.placement;
    assert.ok(first);
    assert.ok(cell.members.every(({ placement }) => placement.model === first.model && sceneryCellKey(placement.x, placement.z) === sceneryCellKey(first.x, first.z)));
    const spread = Math.max(...cell.members.map(({ placement }) => Math.hypot(placement.x - first.x, placement.z - first.z)));
    assert.equal(cell.hideBeyond, sceneryViewDistance(first.model) + spread);
    assert.deepEqual([cell.x, cell.y, cell.z], [first.x, first.y, first.z]);
  }
});
