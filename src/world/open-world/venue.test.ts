import assert from 'node:assert/strict';
import test from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { backdropHills, railRuns } from './venue.ts';

const world = buildWorld(MALIBU);
const { minX, maxX, minZ } = MALIBU.bounds;

test('backdrop hills ring the map without reaching into the drivable area', () => {
  const hills = backdropHills(world);
  assert.ok(hills.length > 10);
  for (const hill of hills) {
    const inside = hill.x + hill.rx > minX && hill.x - hill.rx < maxX && hill.z + hill.rz > minZ;
    assert.ok(!inside, JSON.stringify(hill));
  }
});

test('guard rails run along the land edges of the map', () => {
  const runs = railRuns(world);
  assert.equal(runs.length, 3);
  for (const [ax, az, bx, bz] of runs) {
    assert.ok(ax === bx ? ax === minX || ax === maxX : az === minZ && bz === minZ);
    assert.ok(Math.max(az, bz) < MALIBU.shoreZ);
  }
});
