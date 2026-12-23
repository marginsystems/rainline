import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUNNEL_SOUND, tunnelEcho, tunnelMix } from './tunnel.ts';

const loudness = (echo: Float32Array, from: number, to: number): number => Math.sqrt(echo.slice(from, to).reduce((sum, value) => sum + value * value, 0) / (to - from));

test('the open road has no echo and leaves the car sound alone', () => {
  assert.deepEqual(tunnelMix(0), { send: 0, dry: 1, bodyDb: 0, boxDb: 0, muffleHz: TUNNEL_SOUND.muffleOpenHz });
  assert.deepEqual(tunnelMix(-1), tunnelMix(0));
});

test('going into the tunnel brings the echo up and closes the sound in without a step', () => {
  let last = tunnelMix(0);
  for (let share = 0.05; share <= 1.001; share += 0.05) {
    const mix = tunnelMix(share);
    assert.ok(mix.send > last.send && mix.send - last.send < 0.1);
    assert.ok(mix.dry < last.dry && mix.bodyDb > last.bodyDb && mix.muffleHz < last.muffleHz);
    last = mix;
  }
  assert.ok(Math.abs(last.muffleHz - TUNNEL_SOUND.muffleHz) < 1);
});

test('the echo dies away and differs between the ears', () => {
  const rate = 8000, left = tunnelEcho(rate, 1), right = tunnelEcho(rate, 2);
  assert.equal(left.length, Math.round(rate * TUNNEL_SOUND.seconds));
  assert.ok(left.every((value) => Number.isFinite(value) && Math.abs(value) < 2));
  const early = loudness(left, rate * 0.02, rate * 0.3), middle = loudness(left, rate * 0.8, rate * 1.1), late = loudness(left, rate * 2.2, rate * 2.5);
  assert.ok(early > middle * 2 && middle > late * 3);
  assert.ok(left.some((value, i) => Math.abs(value - (right[i] ?? 0)) > 0.05));
});
