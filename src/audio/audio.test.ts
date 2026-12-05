import assert from 'node:assert/strict';
import { test } from 'node:test';
import { engineToneGain, MIX, musicDuckGain } from './audio.ts';

test('musicDuckGain ducks cleanly during nitrous and pursuit without dropping below the floor', () => {
  assert.equal(musicDuckGain(false, 0), MIX.music);
  assert.ok(musicDuckGain(true, 0) < MIX.music);
  assert.ok(musicDuckGain(false, 1) < MIX.music);
  assert.ok(musicDuckGain(true, 1) < musicDuckGain(true, 0));
  assert.ok(musicDuckGain(true, 5) >= MIX.music * MIX.minMusicShare - 1e-9);
});

test('engineToneGain stacks tunnel resonance, nitrous presence, and racing throttle growl', () => {
  assert.equal(engineToneGain(0, false, false, 1), 0);
  assert.ok(Math.abs(engineToneGain(0, false, true, 1) - MIX.throttleGrowlDb) < 1e-9);
  assert.ok(Math.abs(engineToneGain(1, true, true, 1) - (MIX.tunnelResonanceDb + MIX.nitroPresenceDb + MIX.throttleGrowlDb)) < 1e-9);
});

test('race countdown tones stay subtle so start transitions never clip or overwhelm the mix', () => {
  assert.ok(MIX.countdownBeep <= 0.1);
  assert.ok(MIX.countdownGo <= 0.12);
});
