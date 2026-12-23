import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AIR_TIME, createAirTime, landingWeight } from './air-time.ts';

const DT = 1 / 60;

function fall(seconds: number, fallSpeed: number): { readonly landed: number; readonly most: number } {
  const air = createAirTime();
  let height = 10, most = 0;
  for (let i = 0; i < 30; i++) air.step({ grounded: true }, height, 0, DT);
  assert.equal(air.share, 0);
  for (let t = 0; t < seconds; t += DT) {
    height -= fallSpeed * DT;
    air.step({ grounded: false }, height, 0, DT);
    most = Math.max(most, air.share);
  }
  air.step({ grounded: true }, height, 0, DT);
  const { landed } = air;
  air.step({ grounded: true }, height, 0, DT);
  assert.equal(air.landed, 0);
  return { landed, most };
}

test('a landing is told once, and a long fall lands harder than a hop', () => {
  const jump = fall(2, 6.5), hop = fall(0.4, 4.5), bump = fall(AIR_TIME.worthSeconds / 2, 3);
  assert.ok(jump.landed > 0.8 && jump.landed <= 1, String(jump.landed));
  assert.ok(hop.landed > 0.1 && hop.landed < jump.landed * 0.6, `${hop.landed} ${jump.landed}`);
  assert.equal(bump.landed, 0);
  assert.ok(jump.most > 0.98 && hop.most < 0.95);
  assert.equal(landingWeight(-3, 2), 0);
});

test('the share in the air rises and settles without a step at any frame rate', () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 30, 0.1]) {
    const air = createAirTime();
    let last = 0;
    for (let i = 0; i < 6 / dt; i++) {
      air.step({ grounded: i * dt > 2 }, 0, 0, dt);
      assert.ok(Math.abs(air.share - last) < dt * 6 + 1e-6, `${dt} ${last} ${air.share}`);
      last = air.share;
    }
    assert.equal(air.share, 0);
  }
});

test('with no ride to follow nothing happens', () => {
  const air = createAirTime();
  for (let i = 0; i < 60; i++) air.step(null, i, 0, DT);
  assert.equal(air.share, 0);
  assert.equal(air.flying, false);
});
