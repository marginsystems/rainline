import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStorm, stepStorm, STORM } from './storm.ts';

test('storm fires a lightning flash before its delayed thunder clap and modulates rain squalls', () => {
  const storm = createStorm(() => 0.5);
  storm.nextFlashIn = 0.05;
  let sawFlash = false, sawThunder = false, flashBeforeThunder = false;
  for (let i = 0; i < 200; i++) {
    const sample = stepStorm(storm, 1, 0.02, () => 0.2);
    assert.ok(sample.rainScale >= STORM.squallMinShare - 1e-6 && sample.rainScale <= STORM.squallMaxShare + 1e-6);
    if (sample.flash > 0.4) {
      sawFlash = true;
      if (!sawThunder) flashBeforeThunder = true;
    }
    if (sample.thunder) sawThunder = true;
  }
  assert.ok(sawFlash && sawThunder && flashBeforeThunder);
});

test('clear weather suppresses lightning and thunder', () => {
  const storm = createStorm(() => 0);
  storm.nextFlashIn = 0.01;
  for (let i = 0; i < 60; i++) {
    const sample = stepStorm(storm, 0, 0.05, () => 0);
    assert.equal(sample.flash, 0);
    assert.equal(sample.thunder, false);
  }
});
