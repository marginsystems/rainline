import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JUMP } from '../sim/mirage/course.ts';
import { JUMP_SPEED, jumpSpeed, tooSlowText } from './jump-speed.ts';
import { speedIn } from './units.ts';

test('the speed that is asked for is a round number and enough in both units', () => {
  assert.equal(jumpSpeed('mph'), 110);
  for (const units of ['mph', 'kmh'] as const) {
    const needed = speedIn(units, JUMP.clears * JUMP_SPEED.kmhPerMetre);
    assert.ok(jumpSpeed(units) >= needed && jumpSpeed(units) < needed + JUMP_SPEED.round);
  }
  assert.match(tooSlowText('kmh'), /180 km\/h$/);
});
