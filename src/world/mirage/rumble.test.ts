import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { nightShare, TURN } from '../../../sim/mirage/world.ts';
import type { LandmarkView } from './landmarks.ts';
import { buildRumble, createQuakeWatch, RUMBLE } from './rumble.ts';

const drive = (from: number, to: number, step: number): (readonly [string, number])[] => {
  const watch = createQuakeWatch(), heard: (readonly [string, number])[] = [];
  for (let station = from; station <= to; station += step) {
    const quake = watch(nightShare(station));
    if (quake) heard.push([quake, station]);
  }
  return heard;
};

test('the ground rumbles once when the city rises and once when it sinks', () => {
  for (const step of [0.4, 1.1, 4]) {
    const heard = drive(TURN.nightFrom - 200, TURN.dayTo + 100, step);
    assert.deepEqual(heard.map(([quake]) => quake), ['rise', 'sink']);
    assert.ok(Math.abs((heard[0]?.[1] ?? 0) - TURN.nightFrom) < 12 && Math.abs((heard[1]?.[1] ?? 0) - TURN.dayFrom) < 12);
  }
});

test('a restart in the middle of the night stays quiet', () => {
  const watch = createQuakeWatch();
  assert.deepEqual([0.7, 0.72, 0, 0, 1, 1].map(watch), [null, null, null, null, null, null]);
});

test('the rumble comes from above the camera and keeps the pace of the car', () => {
  const { voices = [], update } = buildRumble(), eye = new THREE.Vector3(4, 2, -9), view = (night: number, speed: number): LandmarkView => ({ dt: 0.016, lap: 1, station: 0, speed, night, dusk: 0, shelter: 0, yaw: 0, eye, car: eye });
  const [rise, sink] = voices;
  assert.ok(rise && sink);
  update(view(0, 60));
  update(view(0.05, 60));
  assert.deepEqual([rise.takes, sink.takes], [1, 0]);
  assert.equal(rise.rate, Math.min(60 / RUMBLE.pace, RUMBLE.rate[1]));
  assert.deepEqual(rise.place.toArray(), [4, 2 + RUMBLE.above, -9]);
  update(view(0.1, 20));
  assert.deepEqual([rise.takes, rise.rate, sink.takes], [1, 60 / RUMBLE.pace, 0]);
});
