import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bloomThresholdFor, RENDER } from './stage.ts';

test('bloom starts at the tuned threshold at the base exposure', () => {
  assert.equal(bloomThresholdFor(RENDER.exposure), RENDER.bloomThreshold);
});

test('a darker exposure raises the bloom threshold so daylight surfaces do not glow', () => {
  assert.ok(bloomThresholdFor(RENDER.exposure / 2) > RENDER.bloomThreshold * 1.9);
});

test('a zero exposure keeps the bloom threshold finite', () => {
  assert.ok(Number.isFinite(bloomThresholdFor(0)));
});
