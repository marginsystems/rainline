import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createFarVoices, FAR, farBend, farMix, type Ear, type FarVoice } from './far-voices.ts';

const ear = (more: Partial<Ear> = {}): Ear => ({ place: new THREE.Vector3(), right: new THREE.Vector3(1, 0, 0), cabin: false, shelter: 0, ...more });
const voice = (x: number, more: Partial<FarVoice> = {}): FarVoice => ({ sound: 'police-siren-loop', place: new THREE.Vector3(x, 0, 0), loud: 1, rate: 1, near: 20, reach: 1000, takes: 0, ...more });

test('a far sound gets quieter and duller with distance and comes from its side', () => {
  const near = farMix(voice(20), ear()), far = farMix(voice(-400), ear()), gone = farMix(voice(1000), ear());
  assert.equal(near.gain, 1);
  assert.ok(far.gain < 0.06 && far.gain > 0 && far.hz < near.hz * 0.4);
  assert.ok(near.pan > 0.8 && far.pan < -0.8);
  assert.equal(gone.gain, 0);
});

test('the cabin and the tunnel both take most of it away', () => {
  const open = farMix(voice(60), ear()), cabin = farMix(voice(60), ear({ cabin: true })), tunnel = farMix(voice(60), ear({ shelter: 1 }));
  assert.ok(cabin.gain < open.gain && cabin.hz < open.hz);
  assert.ok(tunnel.gain < open.gain * 0.2);
});

test('a sound in the same tunnel as the ear is not held back, one inside it is when the ear is out', () => {
  const open = farMix(voice(60), ear()), together = farMix(voice(60, { shelter: 1 }), ear({ shelter: 1 })), inside = farMix(voice(60, { shelter: 1 }), ear());
  assert.equal(together.gain, open.gain);
  assert.ok(inside.gain < open.gain * 0.2);
});

test('the pitch rises on the way in, falls on the way out and ignores a jump', () => {
  assert.ok(farBend(100, 99, 1 / 60) > 1.1);
  assert.ok(farBend(100, 101, 1 / 60) < 0.9);
  assert.equal(farBend(100, 400, 1 / 60), 1);
  assert.equal(farBend(Number.NaN, 400, 1 / 60), 1);
});

const param = (): { value: number; setTargetAtTime(value: number): void } => ({ value: 0, setTargetAtTime(value) { this.value = value; } });

function stand(): { readonly context: BaseAudioContext; readonly started: { readonly at: number; readonly loop: boolean }[]; readonly gains: { readonly value: number }[]; tick(seconds: number): void } {
  const started: { at: number; loop: boolean }[] = [], gains: { value: number }[] = [], node = { connect: (next: unknown) => next, disconnect: () => undefined };
  const context = {
    currentTime: 0,
    createBufferSource: () => ({ ...node, loop: false, playbackRate: param(), stop: () => undefined, start(at: number) { started.push({ at, loop: this.loop }); } }),
    createBiquadFilter: () => ({ ...node, frequency: param() }),
    createGain: () => {
      const gain = param();
      gains.push(gain);
      return { ...node, gain };
    },
    createStereoPanner: () => ({ ...node, pan: param() }),
  };
  return { context: context as unknown as BaseAudioContext, started, gains, tick: (seconds) => { context.currentTime += seconds; } };
}

test('a loop starts once it can be heard, and a single shot waits for the sound to arrive', () => {
  const { context, started, tick } = stand(), rig = createFarVoices(context, {} as AudioNode, () => ({}) as AudioBuffer), loop = voice(1000), shot = { ...voice(343), sound: 'thunder-1' as const, takes: 0 };
  rig.frame([loop, shot], ear());
  assert.deepEqual(started, []);
  loop.place.x = 100;
  tick(1);
  rig.frame([loop, shot], ear());
  rig.frame([loop, shot], ear());
  assert.deepEqual(started, [{ at: 1, loop: true }]);
  shot.takes = 1;
  rig.frame([loop, shot], ear());
  rig.frame([loop, shot], ear());
  assert.deepEqual(started.slice(1), [{ at: 1 + 343 / FAR.soundSpeed, loop: false }]);
});

test('a loop goes quiet once nothing asks for it and comes back when something does', () => {
  const { context, started, gains, tick } = stand(), rig = createFarVoices(context, {} as AudioNode, () => ({}) as AudioBuffer), loop = voice(40);
  rig.frame([loop], ear());
  assert.ok((gains[0]?.value ?? 0) > 0.4);
  tick(1);
  rig.frame([], ear());
  assert.equal(gains[0]?.value, 0);
  tick(1);
  rig.frame([loop], ear());
  assert.ok((gains[0]?.value ?? 0) > 0.4);
  assert.equal(started.length, 1);
});
