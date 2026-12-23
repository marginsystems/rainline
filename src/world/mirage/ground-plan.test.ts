import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, STATION } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { coarseLocator, groundAt, HARBOUR_SITE, harbourLevel, harbourSite, insideHarbour, LAND } from './ground-plan.ts';

const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), site = harbourSite(track);
const spot = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
const beside = (station: number, lateral: number): { x: number; z: number } => {
  frameAlong(track, station, spot);
  return { x: spot.x + spot.nx * lateral, z: spot.z + spot.nz * lateral };
};

test('the harbour cut leaves the hills across the bay alone', () => {
  for (const station of [100, 200, 300]) for (const lateral of [60, 120, 180]) {
    const { x, z } = beside(station, lateral), natural = groundAt(locate(x, z), x, z);
    assert.ok(harbourLevel(site(x, z)) >= natural, `${station} ${lateral}`);
    assert.ok(natural > 0);
  }
});

test('the ground under the harbour houses is cut to their terraces', () => {
  for (const [back, level] of HARBOUR_SITE.steps) assert.ok(Math.abs(harbourLevel({ lateral: 60, back }) - level) < 1e-6);
  assert.ok(insideHarbour({ lateral: 60, back: 20 }));
  assert.ok(!insideHarbour({ lateral: 60, back: 200 }));
});

test('the bridge crosses water and the road runs on land', () => {
  const over = beside((STATION.spanFrom + STATION.spanTo) / 2, 30), dry = beside(200, 60);
  assert.ok(groundAt(locate(over.x, over.z), over.x, over.z) < LAND.seaLevel);
  assert.ok(groundAt(locate(dry.x, dry.z), dry.x, dry.z) > LAND.seaLevel);
});
