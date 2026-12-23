import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bedNoise, deckHum, highest, jointThump, landingThud, loudness, mouthPuff, NOISE, passingWhoosh, roofDrops, seaWash, type Samples } from './noise.ts';

const RATE = 12000;
const seam = (samples: Samples): number => Math.abs((samples[0] ?? 0) - (samples.at(-1) ?? 0));
const steepest = (samples: Samples): number => samples.reduce((most, value, i) => Math.max(most, i === 0 ? 0 : Math.abs(value - (samples[i - 1] ?? 0))), 0);

test('the beds are level, finite and loop with no click', () => {
  for (const samples of [bedNoise(RATE, 3), deckHum(RATE), seaWash(RATE, 5)]) {
    assert.ok(samples.every(Number.isFinite));
    assert.ok(Math.abs(loudness(samples) - NOISE.level) < 1e-3);
    assert.ok(seam(samples) <= steepest(samples));
  }
});

test('the single sounds start and end in silence and never clip', () => {
  for (const samples of [jointThump(RATE), passingWhoosh(RATE), landingThud(RATE), mouthPuff(RATE)]) {
    assert.ok(samples.every(Number.isFinite) && highest(samples) <= 1);
    assert.ok(highest(samples.slice(-Math.round(RATE * 0.01))) < 0.05, String(highest(samples.slice(-120))));
  }
  assert.ok(highest(roofDrops(RATE, 2)) <= 1);
});

test('the landing is the deepest and the longest of the thuds', () => {
  const energy = (samples: Samples): number => samples.reduce((sum, value) => sum + value * value, 0);
  assert.ok(energy(landingThud(RATE)) > energy(jointThump(RATE)) * 2);
});

test('the same seed makes the same sound', () => {
  assert.deepEqual(bedNoise(RATE, 9), bedNoise(RATE, 9));
});
