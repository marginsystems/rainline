import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WAKE, WheelWake } from './wheel-wake.ts';

test('rear tires leave a pair of fading waves, capped at one pair per interval', () => {
  const wake = new WheelWake();
  const live = () => wake.waves.filter(wave => wave.w > 0);
  wake.step(0);
  wake.contact(0, 0, 0);
  wake.contact(-1, 4, 12);
  wake.contact(1, 4, 15);
  wake.contact(1, 6, 25);
  assert.deepEqual(live().map(wave => wave.x), [-1, 1]);
  wake.step(WAKE.interval / 2);
  wake.contact(-1, 7, 12);
  assert.equal(live().length, 2);
  for (let i = 0; i < 30; i++) {
    wake.step(WAKE.interval);
    wake.contact(-1, i, 20);
    wake.contact(1, i, 20);
  }
  assert.equal(live().length, WAKE.capacity);
  wake.step(WAKE.lifetime);
  assert.equal(live().length, 0);
});
