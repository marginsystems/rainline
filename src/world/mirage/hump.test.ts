import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { followHump, HUMP, HUMP_DONE, HUMP_WAVE, humpRise, settleHump } from '../../../sim/mirage/hump.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { createMirageUniforms } from './finish.ts';
import { humpBlocks } from './hump-plan.ts';
import { buildHump, HUMP_SHOW, humpPose } from './hump.ts';
import type { LandmarkView } from './landmarks.ts';

const pen: ProxyHandler<object> = { get: () => () => new Proxy({}, pen), set: () => true }, sheet = (): object => ({ getContext: () => new Proxy({}, pen), addEventListener: () => undefined, removeEventListener: () => undefined });
const FRAME = 1 / 60, view: LandmarkView = { dt: FRAME, lap: 1, station: 0, speed: 0, night: 0, dusk: 0, shelter: 0, yaw: 0, eye: new THREE.Vector3(), car: new THREE.Vector3() };

test('a slab shows exactly the height the cars drive on, once it has cleared the road', () => {
  const into = { share: 0, swing: 0, out: 0, tilt: 0, lean: 0 };
  for (let station = HUMP.from + 4; station < HUMP.to - 4; station += 3) for (let seconds = HUMP_WAVE.wakes; seconds < HUMP_DONE + 0.1; seconds += 0.05) {
    humpPose(station, seconds, into);
    assert.ok(into.out >= 0 && into.out <= 1 && into.swing >= -HUMP_SHOW.waits.sunk);
  }
  humpPose(90, HUMP_DONE, into);
  assert.deepEqual([into.share, into.out], [1, 1]);
  assert.ok(Math.abs(into.swing) < 1e-6 && Math.abs(into.tilt) < 1e-6 && Math.abs(into.lean) < 1e-6 && humpRise(90, HUMP_DONE) > 8);
});

test('on the face of the wave the slabs lean with it, so the road bends up towards the grid instead of making stairs', () => {
  const blocks = humpBlocks(), here = { share: 0, swing: 0, out: 0, tilt: 0, lean: 0 }, next = { ...here };
  let steepest = 0, step = 0, stairs = 0;
  for (let seconds = HUMP_WAVE.wakes; seconds < HUMP_DONE; seconds += 0.05) blocks.forEach(({ to, middle }, i) => {
    const beyond = blocks[i + 1];
    if (!beyond || beyond.to > HUMP.crown) return;
    humpPose(middle, seconds, here);
    humpPose(beyond.middle, seconds, next);
    const low = humpRise(middle, seconds), high = humpRise(beyond.middle, seconds);
    steepest = Math.max(steepest, here.tilt);
    stairs = Math.max(stairs, high - low);
    step = Math.max(step, high - next.tilt * (beyond.middle - to) - low - here.tilt * (to - middle));
  });
  assert.ok(steepest > 0.4 && steepest < 0.9, `${steepest}`);
  assert.ok(step < stairs * 0.6, `${step} instead of ${stairs}`);
});

test('the slabs are hidden while the road is flat, rumble while they rise, are heard once and stand still after that', () => {
  Object.assign(globalThis, { document: { createElement: sheet, createElementNS: sheet } });
  const made = buildHump({ track: BAKE_WORLD.track, shared: createMirageUniforms() }), slabs = made.group.children[0], [voice] = made.voices ?? [];
  assert.ok(slabs && voice);
  settleHump(-14);
  made.update(view);
  assert.deepEqual([slabs.visible, voice.takes, made.jolt], [false, 0, 0]);
  let shaken = 0;
  for (let time = 0; time < HUMP_DONE + 1; time += FRAME) {
    followHump(-14, time < HUMP_WAVE.go ? 'counts' : 'races', FRAME);
    made.update(view);
    shaken = Math.max(shaken, made.jolt ?? 0);
  }
  assert.ok(slabs.visible && shaken > 0 && made.jolt === 0);
  assert.equal(voice.takes, 1);
  followHump(HUMP.until, 'races', FRAME);
  made.update(view);
  assert.equal(slabs.visible, false);
  settleHump(120);
  made.update(view);
  assert.deepEqual([slabs.visible, voice.takes], [true, 1]);
  settleHump(-14);
});
