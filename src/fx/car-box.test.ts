import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHUTTER } from '../render/camera-shutter.ts';
import { besideCar, CAR_BOX } from './car-box.ts';

test('the box that smoke and spray leave free lies inside the car and ends above the road', () => {
  const [wide, tall, long] = CAR_BOX.half, [carWide, , carLong] = SHUTTER.carHalfExtents;
  assert.ok(wide <= carWide && long <= carLong);
  assert.ok(CAR_BOX.high - tall > 0.1, 'the foot of a tyre may stand in its own smoke');
});

test('the share that is left over the car is written into the shader', () => {
  const none = besideCar(0), some = besideCar(0.18);
  assert.ok(none.includes('mix(1.0, 0.0, ') && some.includes('mix(1.0, 0.18, '));
  for (const text of [none, some]) assert.ok(!/undefined|NaN|\$\{/.test(text));
});
