import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LANDING, landingForce } from './landing.ts';

test('a hop throws no sparks and a full jump throws the most', () => {
  assert.equal(landingForce(LANDING.metres[0] - 5), 0);
  assert.equal(landingForce(LANDING.metres[1] + 20), 1);
  assert.ok(landingForce(70) > 0 && landingForce(70) < 1);
});
