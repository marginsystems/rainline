import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAUNCH_DAY } from './festa-plan.ts';
import { LAND } from './ground-plan.ts';
import { MURALS } from './murals.ts';

const BETWEEN = 1.2, LEAD = 3;

test('the paintings keep the lengths their light was baked for', () => {
  assert.deepEqual(MURALS.map(({ metres }) => metres), [21, 27, 20, 31, 21]);
});

test('the wall tells of the launch tonight', () => {
  const texts = MURALS.map(({ text }) => text).join(' ');
  assert.ok(texts.includes('AURORA') && texts.includes('STASERA'), texts);
});

test('the posters hang behind the last painting and end before the wall does', () => {
  const end = MURALS.reduce((at, { metres }) => at + metres + BETWEEN, LAND.terracesFrom + LEAD) - BETWEEN, { from, each, pictures, size: [wide] } = LAUNCH_DAY.posters;
  assert.ok(from - wide / 2 > end + 1, String(end));
  assert.ok(from + (pictures.length - 1) * each + wide / 2 < LAND.terracesTo);
});
