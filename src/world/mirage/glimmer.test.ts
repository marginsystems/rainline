import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { GLIMMER, planGlimmer } from './glimmer.ts';
import { coarseLocator, LAND } from './ground-plan.ts';

const SPREAD = 41, FROM = 800, track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track);
const corners = Array.from({ length: SPREAD * SPREAD }, (_, i) => [i % SPREAD * 40 - FROM, 30 + 45 * Math.sin(i * 0.7), Math.floor(i / SPREAD) * 40 - FROM] as const), land = Float32Array.from(corners.flat());
const { places, tones } = planGlimmer(track, land), onLand = new Map(corners.map(([x, y, z]) => [`${x} ${z}`, y]));

test('every night lamp stands on the real land or beside the road, never in the air', () => {
  assert.ok(places.length > 100);
  assert.equal(tones.length, places.length);
  for (const [x, y, z] of places) {
    const ground = onLand.get(`${x} ${z}`), foot = y - GLIMMER.lift;
    if (ground !== undefined) assert.ok(Math.abs(foot - ground) < 0.01, `${x}, ${z}`);
    else assert.ok(Math.abs(foot - roadLift(locate(x, z).station)) < 0.8, `${x.toFixed(0)}, ${z.toFixed(0)}: ${foot.toFixed(1)} m`);
  }
});

test('no night lamp stands in the sea', () => {
  assert.ok(places.every(([, y]) => y - GLIMMER.lift > LAND.seaLevel));
});
