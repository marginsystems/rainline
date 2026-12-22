import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTrack, MIDNIGHT_LOOP, locate } from '../../sim/track.ts';
import { circuitLots } from './circuit-lots.ts';
import { planSkyline, streetBuildingOccupies } from './skyline.ts';

test('circuit scenery occupies reserved lots outside the barriers', () => {
  const track = buildTrack(MIDNIGHT_LOOP);
  const { streetBlocks } = planSkyline(track);
  const lots = circuitLots(streetBlocks);
  assert.equal(lots.paving.length + lots.remaining.length, streetBlocks.length);
  assert.equal(lots.placements.filter(({ model }) => model === 'brno-saucer').length, 1);
  for (const spot of lots.placements) {
    assert.ok(streetBuildingOccupies(streetBlocks, spot.x, spot.z), spot.model);
    assert.ok(!streetBuildingOccupies(lots.remaining, spot.x, spot.z), spot.model);
    assert.ok(Math.abs(locate(track, spot.x, spot.z, null).lateral) > track.wallOffset + spot.width / 2, spot.model);
  }
});
