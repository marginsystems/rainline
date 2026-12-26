import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstRun, ROAD_RACE, sprayOn } from './road-race.ts';

test('the menu opens with the choice of run only where rivals race, and never while filming', () => {
  assert.deepEqual([firstRun(ROAD_RACE.venue, false), firstRun(ROAD_RACE.venue, true), firstRun('city', false)], ['race', null, null]);
});

test('only a touch device throws fewer drops, every other screen gets all of them', () => {
  assert.deepEqual([sprayOn({ touch: false }), sprayOn({ touch: true })], [1, 0.5]);
});
