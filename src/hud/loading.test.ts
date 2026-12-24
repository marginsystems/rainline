import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLoading, LOADING } from './loading.ts';

test('the three parts of loading make one whole', () => {
  assert.ok(Math.abs(Object.values(LOADING).reduce((sum, share) => sum + share, 0) - 1) < 1e-9);
});

test('the bar only ever moves forward, also when more work turns up', () => {
  const shown: number[] = [], loading = createLoading((share) => { shown.push(share); });
  loading('files', 0.5);
  loading('graphics', 0.4);
  loading('graphics', 0.2);
  loading('files', 1);
  loading('world', 1);
  loading('graphics', 1);
  assert.ok((shown.at(-1) ?? 1) < 0.95, 'the bar waits for the first whole picture');
  loading('passes', 1);
  loading('picture', 1);
  assert.ok(shown.every((share, i) => share > (shown[i - 1] ?? 0)));
  assert.ok(Math.abs((shown.at(-1) ?? 0) - 1) < 1e-9);
});
