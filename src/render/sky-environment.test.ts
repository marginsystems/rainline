import assert from 'node:assert/strict';
import { test } from 'node:test';
import { snapShare } from './sky-environment.ts';

test('the blended sky light only rebuilds in whole steps', () => {
  assert.equal(snapShare(0.04, 0.1), 0);
  assert.ok(Math.abs(snapShare(0.47, 0.1) - 0.5) < 1e-9);
  assert.equal(snapShare(0.97, 0.1), 1);
});

test('the blended sky light share stays between the two photos', () => {
  assert.equal(snapShare(-0.3, 0.1), 0);
  assert.equal(snapShare(1.4, 0.1), 1);
});
