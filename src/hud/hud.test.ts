import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR } from '../../sim/car.ts';
import { formatPerfFps, meterScaleText, nitroStateOf } from './hud.ts';

test('meterScaleText clamps meter fills into [0, 1] and handles non-finite inputs safely', () => {
  assert.equal(meterScaleText(0), 'scaleX(0.000)');
  assert.equal(meterScaleText(0.5), 'scaleX(0.500)');
  assert.equal(meterScaleText(1), 'scaleX(1.000)');
  assert.equal(meterScaleText(-0.4), 'scaleX(0.000)');
  assert.equal(meterScaleText(1.8), 'scaleX(1.000)');
  assert.equal(meterScaleText(Number.NaN), 'scaleX(0.000)');
  assert.equal(meterScaleText(Number.POSITIVE_INFINITY), 'scaleX(0.000)');
});

test('nitroStateOf distinguishes firing, cooling, refill below threshold, and ready states', () => {
  assert.equal(nitroStateOf(0.5, true, 0), 'firing');
  assert.equal(nitroStateOf(0.5, true, 0.4), 'firing');
  assert.equal(nitroStateOf(0.5, false, 0.4), 'cooling');
  assert.equal(nitroStateOf(CAR.boostMinToFire * 0.5, false, 0), 'refill');
  assert.equal(nitroStateOf(CAR.boostMinToFire, false, 0), 'ready');
  assert.equal(nitroStateOf(1, false, 0), 'ready');
});

test('formatPerfFps keeps the placeholder until a positive frame rate is measured', () => {
  assert.equal(formatPerfFps(0), '-- fps');
  assert.equal(formatPerfFps(-5), '-- fps');
  assert.equal(formatPerfFps(Number.NaN), '-- fps');
  assert.equal(formatPerfFps(59.6), '60 fps');
});
