import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrestVisual, starVisual } from './world-hud-visuals.ts';

test('starVisual clamps opacity into [0.18, 1] and handles non-finite inputs safely', () => {
  assert.deepEqual(starVisual(0), { opacity: '0.180', transform: 'scale(0.700)' });
  assert.deepEqual(starVisual(1), { opacity: '1.000', transform: 'scale(1.000)' });
  assert.deepEqual(starVisual(1.5), { opacity: '1.000', transform: 'scale(1.150)' });
  assert.deepEqual(starVisual(-0.5), { opacity: '0.180', transform: 'scale(0.550)' });
  assert.deepEqual(starVisual(Number.NaN), { opacity: '0.180', transform: 'scale(0.700)' });
});

test('arrestVisual clamps spring overshoot and formats hidden and shown transforms', () => {
  assert.deepEqual(arrestVisual(0), { opacity: '0.000', transform: 'translateY(-10.00px) scale(0.940)' });
  assert.deepEqual(arrestVisual(1), { opacity: '1.000', transform: 'translateY(0.00px) scale(1.000)' });
  assert.deepEqual(arrestVisual(2), { opacity: '1.000', transform: 'translateY(2.00px) scale(1.012)' });
  assert.deepEqual(arrestVisual(Number.NEGATIVE_INFINITY), { opacity: '0.000', transform: 'translateY(-10.00px) scale(0.940)' });
});
