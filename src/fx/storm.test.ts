import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('a clap still on its way falls silent when the race moves to a place without a storm', () => {
  const storm = createStorm(() => 0);
  storm.nextFlashIn = 0.01;
  assert.ok(stepStorm(storm, 1, 0.02, () => 1).flash > 0 && storm.thunderIn > 0);
  for (let i = 0; i < 180; i++) assert.deepEqual(Object.values(stepStorm(storm, 0, 1 / 60)).slice(1), [0, false], `${i / 60} s`);
});

test('no lightning and no thunder over the Mirage Coast: the picture never flashes in the sun', () => {
  const over = Number(/storm: ([\d.]+)/.exec(readFileSync('src/world/mirage/venue.ts', 'utf8'))?.[1]), storm = createStorm(() => 0);
  assert.match(readFileSync('src/main.ts', 'utf8'), /stepStorm\(storm, rainStrength \* active\.venue\.storm, dt\)/);
  for (let i = 0; i < 180 * 60; i++) {
    const { flash, thunder } = stepStorm(storm, over, 1 / 60, () => 0);
    assert.ok(flash === 0 && !thunder, `${i / 60} s`);
  }
});
