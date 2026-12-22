import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createFrameRate, formatPerfFps, frameRateWanted } from './frame-rate.ts';

test('the readout is off until the player asks for it', () => {
  assert.equal(frameRateWanted(null), false);
  assert.equal(frameRateWanted('off'), false);
  assert.equal(frameRateWanted('on'), true);
});

test('formatPerfFps keeps the placeholder until a positive frame rate is measured', () => {
  assert.equal(formatPerfFps(0), '-- fps');
  assert.equal(formatPerfFps(Number.NaN), '-- fps');
  assert.equal(formatPerfFps(59.6), '60 fps');
});

test('it switches on and off in place', () => {
  withFakeDom(() => {
    const rate = createFrameRate(false);
    rate.write(60, 'Ultra', 1720, 968);
    rate.show(true);
    assert.equal(fake(rate.element).classes.has('on'), true);
    assert.match(fake(rate.element).textContent, /60 fps.*1720×968/);
  });
});
