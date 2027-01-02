import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachAudioLifecycle, bootSounds, engineToneGain, isDeferredSound, MIX, musicDuckGain } from './audio.ts';
import { ALL_SOUNDS, START_SOUNDS, TRIP_SOUNDS } from './sounds.ts';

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

test('mirage boot skips the 45 unused non-Mirage sounds while preserving START_SOUNDS and TRIP_SOUNDS invariants', () => {
  const mirage = bootSounds('mirage');
  assert.equal(START_SOUNDS.length + TRIP_SOUNDS.length, ALL_SOUNDS.length);
  assert.equal(START_SOUNDS.length - mirage.length, 45);
  assert.ok(mirage.every((name) => !isDeferredSound(name)));
  assert.ok(isDeferredSound('police-siren-loop') && isDeferredSound('police-radio-1') && isDeferredSound('wanted-up') && isDeferredSound('chase-escaped') && isDeferredSound('meme-kick-1'));
  assert.equal(bootSounds('world').length, START_SOUNDS.length);
});

test('audio lifecycle handles iOS interrupted recovery, pagehide/pageshow, gesture recovery, and rejected promises', async () => {
  const listeners = new Map<string, (() => void)[]>(), add = (scope: string) => (type: string, fn: () => void): void => {
    const key = `${scope}:${type}`;
    listeners.set(key, [...(listeners.get(key) ?? []), fn]);
  };
  const emit = (scope: string, type: string): void => {
    for (const fn of listeners.get(`${scope}:${type}`) ?? []) fn();
  };
  let state = 'running', hidden = false, held = false, suspends = 0, resumes = 0;
  const radioPaused: boolean[] = [];
  const context = {
    get state() { return state; },
    suspend: () => { suspends++; return Promise.reject(new Error('denied')); },
    resume: () => { resumes++; return Promise.reject(new Error('gesture')); },
    addEventListener: add('ctx'),
  };
  const doc = { get hidden() { return hidden; }, addEventListener: add('doc') };
  const win = { addEventListener: add('win') };

  attachAudioLifecycle(context, (paused) => { radioPaused.push(paused); }, () => held, doc, win);

  emit('win', 'pagehide');
  assert.deepEqual([suspends, resumes, radioPaused.at(-1)], [1, 0, true]);

  emit('win', 'pageshow');
  assert.deepEqual([suspends, resumes, radioPaused.at(-1)], [1, 1, false]);

  state = 'interrupted';
  emit('ctx', 'statechange');
  assert.equal(resumes, 2);

  emit('win', 'pointerdown');
  assert.equal(resumes, 3);

  emit('win', 'keydown');
  assert.equal(resumes, 4);

  held = true;
  emit('win', 'pointerdown');
  assert.equal(resumes, 4);

  held = false;
  hidden = true;
  emit('ctx', 'statechange');
  assert.equal(resumes, 4);

  hidden = false;
  state = 'running';
  emit('win', 'pointerdown');
  assert.equal(resumes, 4);

  state = 'closed';
  emit('win', 'pointerdown');
  assert.equal(resumes, 4);

  await new Promise((resolve) => setTimeout(resolve, 0));
});
