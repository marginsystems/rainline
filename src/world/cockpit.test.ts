import assert from 'node:assert/strict';
import { test } from 'node:test';
import { speedDial, UNITS } from '../units.ts';
import { COCKPIT, dialFace, needleAngle, speedNeedle } from './cockpit.ts';

test('a needle rests at one end and stops at the other', () => {
  assert.equal(needleAngle(0, 320), COCKPIT.sweep[0]);
  assert.equal(needleAngle(320, 320), COCKPIT.sweep[1]);
  assert.equal(needleAngle(900, 320), COCKPIT.sweep[1]);
  assert.ok(Math.abs(needleAngle(160, 320)) < 1e-9);
});

test('the speed needle points at the same place on the dial as the number says in either unit', () => {
  assert.ok(Math.abs(speedNeedle('mph', 160.9344)) < 1e-9);
  assert.ok(Math.abs(speedNeedle('kmh', 160)) < 1e-9);
  assert.equal(speedNeedle('mph', 0), COCKPIT.sweep[0]);
});

test('the speed dial is painted for the unit in use now, not the one at the start', () => {
  for (const units of ['kmh', 'mph'] as const) {
    UNITS.set(units);
    assert.deepEqual(dialFace('DialSpeed'), speedDial(units));
  }
  assert.equal(dialFace('Paint'), undefined);
});
