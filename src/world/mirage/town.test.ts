import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { coarseLocator, harbourSite, insideHarbour } from './ground-plan.ts';
import { houseAllowed, planTown } from './town.ts';

const track = buildTrack(MIRAGE_COAST), houses = planTown(track);

test('the town is dense and faces the opening straight', () => {
  const start = { ...frameAlong(track, 90, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }) };
  const ahead = houses.filter((house) => {
    const dx = house.x - start.x, dz = house.z - start.z, along = dx * start.tx + dz * start.tz, across = dx * start.nx + dz * start.nz;
    return along > 80 && Math.abs(across) < along;
  });
  assert.ok(ahead.length > 600, `${ahead.length} houses ahead`);
});

test('no house stands on the road, in the harbour or in the water', () => {
  const locate = coarseLocator(track), site = harbourSite(track);
  for (const house of houses) {
    assert.ok(houseAllowed(locate(house.x, house.z)));
    assert.ok(!insideHarbour(site(house.x, house.z)));
  }
});
