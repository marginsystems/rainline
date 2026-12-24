import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { SHUTTER } from '../render/camera-shutter.ts';
import { besideBody, besideCar, bodyBox, CAR_BOX } from './car-box.ts';

test('the box that smoke and spray leave free lies inside the car and ends above the road', () => {
  const [wide, tall, long] = CAR_BOX.half, [carWide, , carLong] = SHUTTER.carHalfExtents;
  assert.ok(wide <= carWide && long <= carLong);
  assert.ok(CAR_BOX.high - tall > 0.1, 'the foot of a tyre may stand in its own smoke');
});

test('the share that is left over the car is written into the shader', () => {
  const none = besideCar(0), some = besideCar(0.18), round = besideBody(0.04);
  assert.ok(none.includes('mix(1.0, 0.0, ') && some.includes('mix(1.0, 0.18, ') && round.includes('mix(0.04, 1.0, '));
  for (const text of [none, some, round]) assert.ok(!/undefined|NaN|\$\{/.test(text) && text.startsWith('float besideCar(vec3 place, vec3 way){'));
});

test('the box of a body reaches from the road to its roof and from bumper to bumper, and the free room round it ends softly', () => {
  const box = bodyBox({ halfWidth: 1.1, front: 2.4, rear: -2, tall: 1.2 });
  const at = (x: number, y: number, z: number): number[] => new Vector3(x, y, z).applyMatrix4(box).toArray().map((value) => Math.round(value * 1e6) / 1e6);
  assert.deepEqual([at(1, 0, -1), at(-1, 1, 1)], [[1.1, 0, -2], [-1.1, 1.2, 2.4]]);
  assert.ok(CAR_BOX.round[0] < 1 && CAR_BOX.round[1] - CAR_BOX.round[0] > 0.3);
});
