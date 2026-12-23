import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BEATS, buildHullLights, HULL_LIGHTS, LIGHT_BEATS, lightBeats } from './helicopter-lights.ts';

const FRAME = 1 / 240;

test('red flies on the left, green on the right and white at the tail', () => {
  const strongest = ({ colour: [red, green, blue] }: (typeof HULL_LIGHTS)[number]): string => (red > 2 * green ? 'red' : green > 2 * blue ? 'green' : 'white');
  const steady = HULL_LIGHTS.filter(({ beat }) => beat === 'steady').map((light) => [strongest(light), Math.sign(light.at[0]), Math.sign(light.at[2])]);
  assert.deepEqual(steady, [['red', 1, -1], ['green', -1, -1], ['white', 0, -1]]);
});

test('every light stays between dark and full, and the landing light waits for the night', () => {
  for (const night of [0, 0.5, 1]) for (let seconds = 0; seconds < 12; seconds += 0.013) for (const power of Object.values(lightBeats(seconds, night, night))) assert.ok(power >= 0 && power <= 1);
  assert.equal(lightBeats(3, 0, 0).landing, 0);
  assert.equal(lightBeats(3, 1, 1).landing, 1);
  assert.ok(lightBeats(3, 0, 0).steady < lightBeats(3, 1, 0).steady);
});

test('the beacon goes dark between its flashes and the strobe fires twice', () => {
  const { beacon, strobe } = LIGHT_BEATS;
  let dark = 0, fires = 0, last = 0, rising = false;
  for (let i = 0; i < beacon.every / FRAME; i++) dark += lightBeats(i * FRAME, 1, 0).beacon === 0 ? FRAME : 0;
  assert.ok(Math.abs(dark - (beacon.every - beacon.lasts)) < 0.02);
  for (let i = 0; i < strobe.every / FRAME; i++) {
    const now = lightBeats(i * FRAME, 1, 0).strobe;
    if (rising && now < last && last > 0.5) fires++;
    rising = now > last;
    last = now;
  }
  assert.equal(fires, 2);
});

test('the lights on the hull take their beat from one list and leave the picture when all are dark', () => {
  const { points, update } = buildHullLights(HULL_LIGHTS), row = points.geometry.getAttribute('aGlow');
  assert.ok(points.material instanceof THREE.ShaderMaterial);
  HULL_LIGHTS.forEach(({ beat }, i) => assert.equal(BEATS[row.getW(i)], beat));
  update({ steady: 0, beacon: 0, strobe: 0, landing: 0, search: 0 }, 1080);
  assert.ok(!points.visible);
  update(lightBeats(0.1, 1, 0), 1080);
  assert.ok(points.visible);
});
