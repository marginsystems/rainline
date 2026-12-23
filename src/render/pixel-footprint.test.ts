import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PUNCH } from '../camera/boost-punch.ts';
import { CHASE } from '../camera/chase-camera.ts';
import { TRACK_LOOK } from '../world/track-mesh.ts';
import { CHASE_VIEW, metresPerPixel, NATIVE_HEIGHT_PIXELS, pixelsAcross, smallestCleanFeatureMetres } from './pixel-footprint.ts';

test('a pixel covers more ground with distance and field of view, and less with resolution', () => {
  assert.ok(Math.abs(metresPerPixel(10, 90, 2000) - 0.01) < 1e-9);
  assert.ok(metresPerPixel(20, 60, 2000) > metresPerPixel(10, 60, 2000));
  assert.ok(metresPerPixel(10, 60, 1000) > metresPerPixel(10, 60, 2000));
  assert.ok(Math.abs(pixelsAcross(0.02, 10, 90, 2000) - 2) < 1e-9);
});

test('the chase view the footprint assumes covers what the camera really does', () => {
  assert.ok(CHASE_VIEW.farMetres >= CHASE.distance + 70 * CHASE.distancePerSpeed + PUNCH.distance + PUNCH.jolt.distance + PUNCH.swell.distance);
  assert.ok(CHASE_VIEW.widestFovDegrees >= CHASE.fov + CHASE.fovAtSpeed + PUNCH.fov + CHASE.shiftKickFov + PUNCH.jolt.fov + PUNCH.swell.fov);
  assert.ok(smallestCleanFeatureMetres() < 0.012, `one pixel on the car is ${(smallestCleanFeatureMetres() * 1000).toFixed(1)} mm`);
});

test('road paint and wall reflectors cover at least a pixel down the road', () => {
  const at = (metres: number): number => metresPerPixel(metres, CHASE.fov, NATIVE_HEIGHT_PIXELS);
  assert.ok(TRACK_LOOK.reflectorFaceSize[1] >= at(100));
  assert.ok(TRACK_LOOK.lineWidth >= at(200));
});
