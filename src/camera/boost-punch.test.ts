import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHUTTER } from '../render/camera-shutter.ts';
import { createBoostPunch, PUNCH } from './boost-punch.ts';

const FRAME = 1 / 60;

function run(frames: number, boost: (tick: number) => { boosting: boolean; boost: number }, punch = createBoostPunch()) {
  const seen = Array.from({ length: frames }, (_, tick) => {
    const lit = punch.step(boost(tick), FRAME);
    return { lit, fov: punch.fov, distance: punch.distance, tremble: punch.tremble };
  });
  return { punch, seen };
}

test('the camera is thrown back at the start, then rests closer and wider, so the world rushes past and the car stays large', () => {
  const { punch, seen } = run(90, () => ({ boosting: true, boost: 1 }));
  assert.deepEqual(seen.map(({ lit }) => lit).filter(Boolean), [true]);
  assert.ok(Math.max(...seen.slice(0, 18).map(({ distance }) => distance)) > PUNCH.jolt.distance * 0.3 && PUNCH.distance < 0);
  assert.ok(Math.abs(punch.distance - PUNCH.distance) < 0.01 && Math.abs(punch.fov - PUNCH.fov) < 0.1);
});

test('the turbo moves the camera evenly instead of throwing it in the first two frames', () => {
  const { seen } = run(12, () => ({ boosting: true, boost: 1 })), steps = seen.map(({ distance }, tick) => distance - (seen[tick - 1]?.distance ?? 0));
  assert.ok(Math.max(...steps.map(Math.abs)) < 0.1, `one frame moved ${Math.max(...steps.map(Math.abs))} m`);
  steps.forEach((step, tick) => assert.ok(tick === 0 || Math.abs(step - (steps[tick - 1] ?? 0)) < 0.06, `${tick}`));
});

test('no frame widens the view so far that the motion blur takes it for a cut', () => {
  const { seen } = run(200, (tick) => ({ boosting: tick < 100, boost: 1 - tick / 100 }));
  let last = 0;
  for (const { fov } of seen) {
    assert.ok(Math.abs(fov - last) * 2 < SHUTTER.cutFov);
    last = fov;
  }
});

test('the last tenth of the bar shakes the camera more than the rest and all of it dies away', () => {
  const steady = run(60, () => ({ boosting: true, boost: 0.6 }));
  const still = steady.punch.tremble;
  const { punch } = run(17, (tick) => ({ boosting: true, boost: 0.1 * (1 - tick / 17) }), steady.punch);
  assert.ok(punch.tremble > still * 3);
  run(150, () => ({ boosting: false, boost: 0 }), punch);
  assert.ok(Math.abs(punch.distance) < 0.005 && Math.abs(punch.fov) < 0.05 && punch.tremble < 1e-5);
});
