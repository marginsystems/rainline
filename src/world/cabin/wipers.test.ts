import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sinceWiped, WIPERS, Wipers, wiperShare } from './wipers.ts';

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
