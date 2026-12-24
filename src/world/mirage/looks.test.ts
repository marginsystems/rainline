import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATION } from '../../../sim/mirage/course.ts';
import { worldAt } from '../../../sim/mirage/world.ts';
import { LOOKS, lookAt } from './looks.ts';

test('every world has its own look', () => {
  assert.deepEqual(lookAt(worldAt(60)), LOOKS.riviera);
  assert.deepEqual(lookAt(worldAt(1100)), LOOKS.downtown);
  assert.deepEqual(lookAt(worldAt(STATION.tunnelFrom + 40)), LOOKS.amber);
});

test('the look never jumps between two metres', () => {
  for (let station = 1; station < 2500; station++) {
    const before = lookAt(worldAt(station - 1)), after = lookAt(worldAt(station));
    assert.ok(Math.abs(after.saturation - before.saturation) < 0.03, `saturation jumps at ${station}`);
    assert.ok(Math.abs(after.shadows[2] - before.shadows[2]) < 0.03, `shadows jump at ${station}`);
    assert.ok(Math.abs(after.contrast - before.contrast) < 0.03, `contrast jumps at ${station}`);
    assert.ok(Math.abs(after.lights[2] - before.lights[2]) < 0.03, `warmth jumps at ${station}`);
    assert.ok(Math.abs(after.pale - before.pale) < 0.06, `the warm haze jumps at ${station}`);
    assert.ok(Math.abs(after.yellow - before.yellow) < 0.05, `the yellow of the light jumps at ${station}`);
  }
});

test('the day is a warm evening, and the dusk stays warm between it and the night', () => {
  const warmth = ({ lights }: { readonly lights: readonly [number, number, number] }): number => lights[0] - lights[2];
  assert.ok(warmth(LOOKS.riviera) > 0.05 && warmth(LOOKS.sunset) > 0 && warmth(LOOKS.riviera) > warmth(LOOKS.sunset) && warmth(LOOKS.downtown) < 0);
  assert.ok(LOOKS.riviera.pale > LOOKS.sunset.pale && LOOKS.downtown.pale === 0);
});
