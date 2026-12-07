import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDayPhoto, loadNightPhoto } from './night-sky.ts';

test('every night sky shares one load of the night photo', () => {
  assert.equal(loadNightPhoto(), loadNightPhoto());
});

test('every town sky shares one load of the day sky photo', () => {
  assert.equal(loadDayPhoto(), loadDayPhoto());
});
