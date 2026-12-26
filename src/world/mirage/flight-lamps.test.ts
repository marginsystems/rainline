import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { createWays, flightHeight, rampHeight, SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { FLIGHT_LAMPS, flightLamp, inFlightLight } from './flight-lamps.ts';
import { createCarLamps } from './lamps.ts';

const main = buildTrack(MIRAGE_COAST), { sky } = createWays(main), dark = { uBlaze: { value: { r: 0 } }, uBlazeAt: { value: { x: -440, y: 60, z: 600 } } }, launching = { ...dark, uBlaze: { value: { r: FLIGHT_LAMPS.blaze.full } } };
const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

function carAt(along: number): { car: { x: number; y: number; z: number; along: number }; left: THREE.Vector3; ahead: THREE.Vector3 } {
  frameAlong(sky.track, along, frame);
  return { car: { x: frame.x, y: along < SKY.leaps ? rampHeight(along) : flightHeight(along), z: frame.z, along }, left: new THREE.Vector3(frame.nx, 0, frame.nz), ahead: new THREE.Vector3(frame.tx, 0, frame.tz) };
}

function light(along: number, blaze = dark): { top: number; left: number; right: number; back: number; whole: number } {
  const { car, left, ahead } = carAt(along), lamps = createCarLamps(main, blaze), up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3(), sums = { top: 0, left: 0, right: 0, back: 0, whole: 0 };
  lamps.update(sky.toMain(along), car);
  for (const lamp of lamps.group.children) {
    if (!(lamp instanceof THREE.PointLight)) continue;
    way.copy(lamp.position).sub(car);
    const far = way.length(), falls = lamp.intensity / Math.max(far ** lamp.decay, 0.01) * Math.max(0, 1 - (far / lamp.distance) ** 4) ** 2;
    way.normalize();
    sums.top += falls * Math.max(0, way.dot(up));
    sums.left += falls * Math.max(0, way.dot(left));
    sums.right += falls * Math.max(0, -way.dot(left));
    sums.back += falls * Math.max(0, -way.dot(ahead));
    sums.whole += falls;
  }
  return sums;
}

test('from the ramp into the night flight the light on the car never jumps', () => {
  for (const blaze of [dark, launching]) for (let along = 1270; along < 1800; along += 0.5) {
    const now = light(along, blaze), next = light(along + 0.5, blaze);
    for (const side of ['top', 'left', 'right', 'back'] as const) assert.ok(Math.abs(next[side] - now[side]) < 0.35, `${side} at ${along}: ${now[side]} to ${next[side]}`);
  }
});

test('on the ramp and in the night flight the roof and the flanks are lit until day comes', () => {
  for (let along = SKY.climbs + 5; along < 1600; along += 5) {
    const { top, left, right, back, whole } = light(along);
    assert.ok(top > 0.5 && right > 1.2 && (left > 0.2 || back > 0.4) && whole < 6, `${along}: ${top} ${left} ${right} ${back} ${whole}`);
  }
});

test('the rocket lights the car from its own side, and daylight needs no lamp', () => {
  assert.ok(light(1470, launching).left > light(1470).left * 1.8);
  assert.equal(light(1770, launching).whole, 0);
});

test('the lights fly along close to the car, so they never move over the quay or the bridge', () => {
  const { car } = carAt(1460);
  for (const which of [0, 1] as const) {
    const { at: [x, y, z] } = flightLamp(which, 1457, car, launching);
    assert.ok(Math.hypot(x - car.x, y - car.y, z - car.z) < FLIGHT_LAMPS.away * 1.5);
  }
  assert.equal(inFlightLight(SKY.nose), 0);
  assert.equal(inFlightLight(SKY.leaps), 1);
});
