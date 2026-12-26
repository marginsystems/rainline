import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HUMP } from '../../sim/mirage/hump.ts';
import { ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { firstRun, firstTraffic, ROAD_RACE, sprayOn } from './road-race.ts';

test('the menu opens with the choice of run only where rivals race, and never while filming', () => {
  assert.deepEqual([firstRun(ROAD_RACE.venue, false), firstRun(ROAD_RACE.venue, true), firstRun('city', false)], ['race', null, null]);
});

test('only a touch device throws fewer drops, every other screen gets all of them', () => {
  assert.deepEqual([sprayOn({ touch: false }), sprayOn({ touch: true })], [1, 0.5]);
});

test('from the grid the first car of the traffic stands behind the hill, further round the lap nothing changes', () => {
  for (const staged of [false, true]) assert.equal(firstTraffic(-13, staged) - 13, HUMP.to);
  assert.deepEqual([firstTraffic(1010, false), firstTraffic(1010, true)], [ROAD_TRAFFIC.firstSpawn, ROAD_TRAFFIC.stagedSpawn]);
});
