import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENGINE_LAYERS, ENGINE_MIX, engineMix, type LoopSound } from './sounds.ts';

const ALL_LAYERS: readonly LoopSound[] = ENGINE_LAYERS.map((layer) => layer.name);

test('engineMix keeps every playback rate at or above the floor and unit-normalizes volumes', () => {
  for (let i = 0; i <= 20; i++) {
    const rpm = i / 20;
    const mix = engineMix(rpm, ALL_LAYERS);
    assert.equal(mix.length, ENGINE_LAYERS.length);
    const energy = mix.reduce((sum, entry) => sum + entry.volume * entry.volume, 0);
    assert.ok(Math.abs(energy - 1) < 1e-6, `rpm ${rpm} energy ${energy}`);
    for (const entry of mix) {
      assert.ok(entry.rate >= ENGINE_MIX.minRate - 1e-9, `${entry.name} rate ${entry.rate} at rpm ${rpm}`);
      assert.ok(entry.rate <= ENGINE_MIX.maxRate + 1e-9, `${entry.name} rate ${entry.rate} at rpm ${rpm}`);
    }
  }
});

test('engineMix keeps engine-low-loop pitched above idle when accelerating from rest', () => {
  const lowAtLaunch = engineMix(0.32, ALL_LAYERS).find((entry) => entry.name === 'engine-low-loop');
  const idleAtLaunch = engineMix(0.32, ALL_LAYERS).find((entry) => entry.name === 'engine-idle-loop');
  assert.ok(lowAtLaunch && idleAtLaunch);
  assert.ok(lowAtLaunch.rate > idleAtLaunch.rate, `low ${lowAtLaunch.rate} <= idle ${idleAtLaunch.rate}`);
  assert.ok(lowAtLaunch.volume > 0);
});

test('engineMix falls back cleanly to single engine-loop when multi-layer stems are unavailable', () => {
  const mix = engineMix(0.25, ['engine-loop']);
  assert.equal(mix.length, 1);
  assert.equal(mix[0]?.name, 'engine-loop');
  assert.equal(mix[0]?.volume, 1);
  assert.ok((mix[0]?.rate ?? 0) >= ENGINE_MIX.minRate - 1e-9);
  assert.ok((mix[0]?.rate ?? 0) <= ENGINE_MIX.maxRate + 1e-9);
});
