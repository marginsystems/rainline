import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COCKPIT, needleAngle } from './cockpit.ts';

test('a needle rests at one end and stops at the other', () => {
  assert.equal(needleAngle(0, 320), COCKPIT.sweep[0]);
  assert.equal(needleAngle(320, 320), COCKPIT.sweep[1]);
  assert.equal(needleAngle(900, 320), COCKPIT.sweep[1]);
  assert.ok(Math.abs(needleAngle(160, 320)) < 1e-9);
});
