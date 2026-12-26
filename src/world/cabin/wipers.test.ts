import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bladeAside, bladeSmear, sinceWiped, WIPERS, Wipers, wiperShare } from './wipers.ts';

test('a wiper goes up, comes back and rests', () => {
  assert.equal(wiperShare(0), 0);
  assert.ok(Math.abs(wiperShare(WIPERS.moving / 2) - 1) < 1e-9);
  assert.ok(wiperShare(WIPERS.moving - 1e-6) < 1e-6);
  assert.equal(wiperShare(0.95), 0);
});

test('the glass is clear right behind the blade and wet again before it comes back', () => {
  for (const phase of [0.1, 0.35, 0.6, 0.9].map((part) => part * WIPERS.moving)) assert.ok(sinceWiped(wiperShare(phase), phase + 0.002) < 0.01, `${phase}`);
  assert.ok(sinceWiped(0.5, WIPERS.moving / 4 - 0.01) > 0.4);
  for (let phase = 0; phase < 1; phase += 0.01) for (const share of [0, 0.3, 1]) {
    const seconds = sinceWiped(share, phase);
    assert.ok(seconds >= 0 && seconds <= WIPERS.seconds + 1e-9, `${share} at ${phase}: ${seconds}`);
  }
});

test('the blade is as thin as a real one and its smear at full speed is thinner than the blade', () => {
  const { blade: { thick, tip }, arm, moving, seconds, reach: [, high] } = WIPERS, step = 1e-4;
  let fastest = 0;
  for (let phase = 0; phase < moving; phase += 0.002) fastest = Math.max(fastest, Math.abs(wiperShare(phase + step) - wiperShare(phase)) / (step * seconds));
  assert.ok(tip < thick && thick * 2 < 0.013 && arm.thick[1] < arm.thick[0] && arm.thick[0] * 2 < 0.02);
  assert.ok(bladeSmear(fastest, high) < thick * 2, `${bladeSmear(fastest, high)} m of smear`);
  assert.equal(bladeSmear(0, high), 0);
});

test('a resting wiper lies under the edge of the glass, all of it', () => {
  const { blade: { thick }, joint, arm, rise, low, reach: [near, high] } = WIPERS;
  for (let far = near; far <= high; far += 0.01) assert.ok(low + bladeAside(far) + thick < 0, `${far}`);
  assert.ok(low + Math.max(joint.thick, arm.thick[0]) < 0 && rise.from > 0.04 && rise.up[0] + rise.up[1] > 0);
});

test('the wipers finish their stroke when the rain stops and stay down in the dry', () => {
  const wipers = new Wipers();
  for (let i = 0; i < 100; i++) wipers.step(0, 1 / 60);
  assert.equal(wipers.phase, 0);
  for (let i = 0; i < 20; i++) wipers.step(0.4, 1 / 60);
  assert.ok(wipers.share > 0 && wipers.pace > 0);
  let last = wipers.share;
  for (let i = 0; i < 200; i++) {
    wipers.step(0, 1 / 60);
    assert.ok(Math.abs(wipers.share - last) < 0.08);
    last = wipers.share;
  }
  assert.deepEqual([wipers.phase, wipers.share], [0, 0]);
});
