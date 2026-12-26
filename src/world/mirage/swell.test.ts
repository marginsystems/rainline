import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SWELL, SWELL_WAVE } from '../../../sim/mirage/swell.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createMirageUniforms } from './finish.ts';
import type { LandmarkView } from './landmarks.ts';
import { buildSwell, swellGone } from './swell.ts';

const track = buildTrack(MIRAGE_COAST);
const view = (station: number): LandmarkView => ({ dt: 1 / 60, lap: 1, station, speed: 62, night: 0, dusk: 0, shelter: 0, yaw: 0, eye: new THREE.Vector3(), car: new THREE.Vector3() });

const pen: ProxyHandler<object> = { get: () => () => new Proxy({}, pen), set: () => true }, sheet = (): object => ({ getContext: () => new Proxy({}, pen), addEventListener: () => undefined, removeEventListener: () => undefined });

test('the wave runs once a lap, is heard once and stays up until the cars are far past the line', () => {
  Object.assign(globalThis, { document: { createElement: sheet, createElementNS: sheet } });
  const { voices = [], update } = buildSwell({ track, shared: createMirageUniforms() });
  for (let station = 2000; station < track.length; station += 1) update(view(station));
  for (let station = 0; station < 2000; station += 1) update(view(station));
  assert.equal(voices[0]?.takes, 1);
  assert.equal(swellGone(SWELL_WAVE.trigger, 0), 0);
  assert.equal(swellGone(track.length - 1, 0), 1);
  assert.equal(swellGone(10, 0), 1);
  assert.equal(swellGone(SWELL.stands, 0), 0);
});
