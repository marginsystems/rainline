import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createJumpMeter, fillsBoost, JUMP_METER } from './jump-meter.ts';

test('a jump is measured once, from the lip to the landing', () => {
  const meter = createJumpMeter();
  assert.equal(meter(false, false, 100), null);
  assert.equal(meter(true, false, 110), null);
  assert.equal(meter(true, false, 140), null);
  assert.equal(meter(false, false, 158.4), 48);
  assert.equal(meter(false, false, 160), null);
});

test('a small hop and a fall that ends in a rescue are not called out', () => {
  const meter = createJumpMeter();
  meter(true, false, 10);
  assert.equal(meter(false, false, 10 + JUMP_METER.worthMetres - 1), null);
  meter(true, false, 40);
  assert.equal(meter(false, true, 90), null);
  assert.equal(meter(false, false, 91), null);
});

test('only a jump as long as the bridge gap fills the boost', () => {
  assert.ok(fillsBoost(JUMP_METER.refillsFrom));
  assert.ok(!fillsBoost(JUMP_METER.refillsFrom - 1));
  assert.ok(!fillsBoost(null));
});
