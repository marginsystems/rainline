import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPassByTracker } from './passby.ts';
import { createVehicle } from './traffic.ts';

test('oncoming fast pass triggers once, scales with closeness, and rearms after clearing', () => {
  const tracker = createPassByTracker();
  const oncoming = createVehicle('truck', 102, 1.85, 22, -1);
  const first = tracker.step([oncoming], 100, -1.85, 36);
  assert.ok(first && first.oncoming && first.heavy && first.intensity > 0.3);
  assert.equal(tracker.step([oncoming], 100, -1.85, 36), null);
  oncoming.distance = 80;
  assert.equal(tracker.step([oncoming], 100, -1.85, 36), null);
  oncoming.distance = 101;
  assert.ok(tracker.step([oncoming], 100, -1.85, 36));
});

test('slow same-direction crawl does not trigger a pass-by whoosh', () => {
  const tracker = createPassByTracker();
  const neighbour = createVehicle('car', 101, -1.85, 20, 1);
  assert.equal(tracker.step([neighbour], 100, -5.55, 28), null);
});
