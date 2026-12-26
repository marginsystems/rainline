import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frontPhase, type Wave } from '../../../sim/mirage/world.ts';
import { goneShare, heave, HEAVE, lateBy, leadStation, risen, settledAt, sinking, swing, SWING, swung } from './heave.ts';

test('a section comes up slowly, passes its place a little and settles on it', () => {
  const pose = { up: 0, tilt: 0 }, drop = 12, ups = Array.from({ length: 401 }, (_, i) => heave(i / 400, drop, pose).up), steps = ups.slice(1).map((up, i) => up - (ups[i] ?? 0));
  assert.equal(ups[0], -drop);
  assert.equal(ups.at(-1), 0);
  assert.ok(Math.max(...ups) > 0.1 && Math.max(...ups) < 0.3);
  assert.ok(Math.max(...steps.map(Math.abs)) < drop * 0.008, `${Math.max(...steps)}`);
  assert.ok((steps[8] ?? 1) < Math.max(...steps) / 8);
  assert.equal(heave(1, drop, pose).tilt, 0);
  assert.equal(sinking(0), 0);
});

test('every wave closes just before the leading car: in place 30 m ahead of it, still moving where the player looks', () => {
  const { deck, slip } = HEAVE.waves;
  for (const [wave, from, to] of [[deck, 1262, 1412], [slip, 1996, 2136]] as const) for (let at = from; at < to; at++) assert.ok(at - settledAt(wave, at) < 100, `${at} is closed at ${settledAt(wave, at)}`);
  for (const wave of Object.values(HEAVE.waves) as Wave[]) for (const ahead of [0, 60, 170]) for (let at = wave.from - 60; at < wave.from + 290; at += 7) {
    const locks = settledAt(wave, at);
    assert.ok(at - locks >= 30 || at < wave.from, `${at} locks at ${locks}`);
    if (locks - ahead > wave.trigger - ahead) assert.ok(frontPhase(wave, locks - ahead + 0.01, ahead, at, lateBy(wave, at)) === 1);
    assert.equal(frontPhase(wave, wave.trigger - ahead - 0.01, ahead, at, lateBy(wave, at)), 0);
    assert.ok(frontPhase(wave, wave.trigger - ahead + 0.5, ahead, at, lateBy(wave, at)) < 0.03);
  }
  assert.equal(leadStation(HEAVE.waves.deck, HEAVE.waves.deck.until, 0), 0);
});

test('the arm comes up from the deep, swings past its height a little and stands still on it', () => {
  const tip = { high: 8.5, share: 1 }, hinge = { high: 0, share: 0 }, middle = { high: 2.6, share: 0.5 }, deep = -9, heights = (point: typeof tip): number[] => Array.from({ length: 1001 }, (_, i) => swung(i / 1000, point, deep));
  for (const point of [tip, middle, hinge]) {
    const all = heights(point), last = all.at(-1) ?? Number.NaN;
    assert.equal(all[0], deep);
    assert.ok(Math.abs(last - point.high) < 1e-9 && Math.max(...all) <= point.high * (1 + SWING.over) + 1e-9, `${last}`);
    all.slice(1).forEach((high, i) => assert.ok(Math.abs(high - (all[i] ?? 0)) < 0.08, `${i}`));
  }
  const rises = heights(tip), up = rises.findIndex((high) => high > 0.5) / 1000, done = rises.findIndex((high) => high > 8) / 1000, { trigger, rate, flipMetres } = SWING.wave;
  assert.ok(trigger + up * flipMetres / rate > 1205 && (done - up) * flipMetres / rate > 40, `from ${up} to ${done}`);
});

test('a piece of the arm keeps both ends on the line of the whole arm, and its ram follows upright', () => {
  const arm = { near: { high: 4, share: 0.6 }, far: { high: 5.4, share: 0.72 }, metres: 9.3, deep: -9, carries: 1 }, pose = { up: 0, tilt: 0 };
  for (let phase = 0; phase <= 1; phase += 0.02) {
    swing(phase, arm, pose);
    const from = arm.near.high + pose.up, slope = Math.atan2(arm.far.high - arm.near.high, arm.metres) - pose.tilt, to = from + Math.hypot(arm.metres, arm.far.high - arm.near.high) * Math.sin(slope);
    assert.ok(Math.abs(from - swung(phase, arm.near, arm.deep)) < 1e-9 && Math.abs(to - swung(phase, arm.far, arm.deep)) < 0.03, `${phase}: ${from} ${to}`);
    swing(phase, { ...arm, carries: 0.6 }, pose);
    assert.ok(Math.abs(pose.up - (swung(phase, arm.far, arm.deep) - arm.far.high) * 0.6) < 1e-9 && pose.tilt === 0);
  }
  assert.deepEqual(swing(1, arm, pose), { up: 0, tilt: 0 });
});

test('at its end a wave goes dark first and then sinks without a jump, so nothing is left to take away', () => {
  const { metres, dark, drop } = HEAVE.goes;
  for (const wave of Object.values(HEAVE.waves) as Wave[]) for (const ahead of [0, 170]) {
    const from = wave.until - metres, at = wave.from + 20;
    assert.equal(risen(wave, from, ahead, at), 1);
    assert.equal(leadStation(wave, from, 0), from);
    assert.equal(goneShare(wave, from + metres * dark - 0.01), 0);
    assert.ok(leadStation(wave, from + metres * dark + 0.01, ahead) < wave.trigger + 0.01 && leadStation(wave, wave.until - 0.01, ahead) > wave.trigger);
    for (let station = from; station < wave.until; station++) assert.ok((goneShare(wave, station + 1 - 0.001) - goneShare(wave, station)) * drop < 0.6);
    assert.ok(goneShare(wave, wave.until - 0.1) > 0.9999 && risen(wave, wave.until - 0.1, ahead, at) < 0.0001);
    assert.equal(risen(wave, wave.until, ahead, at), 0);
  }
});
