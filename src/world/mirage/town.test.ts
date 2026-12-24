import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOWN } from './town.ts';

test('a house is drawn close up or from afar, with no gap between the two', () => {
  const [near, far] = TOWN.levels;
  assert.equal(near.from, 0);
  assert.equal(near.until, far.from);
  assert.equal(far.until, 0);
});
