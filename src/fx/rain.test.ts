import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { RAIN, rainShown } from './rain.ts';
import { STORM } from './storm.ts';

test('the first drops stay faint, so they do not lie over a sunset road like scratches, and the weakest squall of a night is as thick as ever', () => {
  const night = Number(/rainAmount: ([\d.]+)/.exec(readFileSync('src/world/mirage/venue.ts', 'utf8'))?.[1]), least = night * STORM.squallMinShare;
  assert.equal(rainShown(0), 0);
  for (const strength of [least, night, 1, 1.15]) assert.equal(rainShown(strength), strength);
  assert.ok(rainShown(least * 0.4) * RAIN.opacity < 0.012);
});

test('rain grows with the weather and never jumps', () => {
  for (let strength = 0; strength < 1.15; strength += 0.01) {
    const step = rainShown(strength + 0.01) - rainShown(strength);
    assert.ok(step >= 0 && step < 0.035, String(strength));
  }
});
