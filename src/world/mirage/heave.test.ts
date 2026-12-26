import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frontPhase, type Wave } from '../../../sim/mirage/world.ts';
import { goneShare, heave, HEAVE, lateBy, leadStation, risen, settledAt, sinking } from './heave.ts';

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
