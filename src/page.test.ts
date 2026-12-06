import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readStorage, writeStorage } from './page.ts';

test('storage reads as empty and refuses writes where the page has none', () => {
  assert.equal(readStorage('rainline.track'), null);
  assert.equal(writeStorage('rainline.track', 'coast'), false);
});
