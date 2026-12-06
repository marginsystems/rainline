import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadNightPhoto } from './night-sky.ts';

test('every night sky shares one load of the night photo', () => {
  assert.equal(loadNightPhoto(), loadNightPhoto());
});
