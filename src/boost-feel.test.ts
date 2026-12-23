import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR } from '../sim/car.ts';
import { BOOST_FEEL, createBoostFeel } from './boost-feel.ts';

const FRAME = 1 / 60;

test('the punch is short: one flash, one push past the mark, then a steady pull', () => {
  const feel = createBoostFeel(), flashes: number[] = [], pushes: number[] = [];
  let lit = 0;
  for (let tick = 0; tick < 90; tick++) {
    feel.step(true, 1, FRAME);
    lit += Number(feel.lit);
    flashes.push(feel.flash);
    pushes.push(feel.push);
  }
  assert.equal(lit, 1);
  assert.ok(Math.max(...flashes) > 0.8 && flashes.indexOf(Math.max(...flashes)) < 4);
  assert.ok(flashes.slice(Math.round(0.35 / FRAME)).every((flash) => flash < 0.03));
  assert.ok(Math.max(...pushes) > 1.05 && Math.max(...pushes) < 1.25);
  assert.ok(Math.abs((pushes.at(-1) ?? 0) - 1) < 0.01);
  assert.equal(feel.burn, 1);
});

test('the fire builds only in the last tenth of the bar', () => {
  const feel = createBoostFeel(), built = new Map<number, number>();
  for (let left = 1; left > 0; left -= CAR.boostDrain * FRAME) {
    feel.step(true, left, FRAME);
    built.set(left, feel.swell);
  }
  for (const [left, swell] of built) if (left > BOOST_FEEL.lastTenth[1]) assert.equal(swell, 0);
  assert.ok(feel.swell > 0.8);
});

test('it ends once, swings a little past rest and settles', () => {
  const feel = createBoostFeel();
  for (let tick = 0; tick < 90; tick++) feel.step(true, 1, FRAME);
  let spent = 0, lowest = 0;
  for (let tick = 0; tick < 120; tick++) {
    feel.step(false, 0, FRAME);
    spent += Number(feel.spent);
    lowest = Math.min(lowest, feel.push);
  }
  assert.equal(spent, 1);
  assert.ok(lowest < -0.03 && lowest > -0.2);
  assert.ok(Math.abs(feel.push) < 0.01 && feel.burn === 0 && feel.swell < 0.001);
});

test('nothing jumps between two frames, a pause changes nothing and a reset starts clean', () => {
  const feel = createBoostFeel();
  let push = 0, swell = 0;
  for (let tick = 0; tick < 200; tick++) {
    feel.step(tick < 100, 1 - tick / 100, FRAME);
    assert.ok(Math.abs(feel.push - push) < 0.2 && Math.abs(feel.swell - swell) < 0.3, `tick ${tick}`);
    push = feel.push;
    swell = feel.swell;
  }
  feel.step(true, 1, FRAME);
  const { burn } = feel;
  feel.step(true, 1, 0);
  assert.equal(feel.burn, burn);
  assert.equal(feel.lit, false);
  feel.reset();
  assert.deepEqual([feel.burn, feel.push, feel.flash, feel.swell], [0, 0, 0, 0]);
  feel.reset(true);
  feel.step(true, 1, FRAME);
  assert.equal(feel.lit, false);
  assert.ok(Math.abs(feel.push - 1) < 1e-9);
});
