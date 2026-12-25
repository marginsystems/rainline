import assert from 'node:assert/strict';
import test from 'node:test';
import { COURSE_METRES, MIRAGE_COAST, STATION } from '../../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { CLOUD_SHADE, CLOUD_SHADE_GLSL, cloudSunAt } from './cloud-shade.ts';

const SUN = { x: 0.314, y: 0.401, z: 0.861 };
const track = buildTrack(MIRAGE_COAST);
const alongLap = (step: number): number[] => Array.from({ length: Math.floor(COURSE_METRES / step) }, (_, i) => {
  const { x, z } = sampleAt(track, i * step);
  return cloudSunAt(x, 0, z, SUN);
});

const DAYLIGHT = (station: number): boolean => station < STATION.tunnelFrom || station > STATION.spanTo;

test('the daylight half of the lap has more sun than shade, and real shade in between', () => {
  const light = alongLap(5).filter((_, i) => DAYLIGHT(i * 5)), sunny = light.filter((share) => share > 0.9).length / light.length, shaded = light.filter((share) => share < 0.45).length / light.length;
  assert.ok(sunny > 0.45 && sunny < 0.75, `sunny ${sunny}`);
  assert.ok(shaded > 0.15 && shaded < 0.35, `shaded ${shaded}`);
  assert.ok(light.every((share) => share >= CLOUD_SHADE.left && share <= 1));
});

test('the vineyard, the last sweep to the shore, the harbour street and the finish lie in the sun', () => {
  const light = alongLap(5);
  for (const [name, from, to] of [['vineyard', 110, 300], ['shore', STATION.spanTo, 1780], ['harbour', 1794, 1864], ['finish', 2490, 2580]] as const) {
    for (let station = Math.ceil(from / 5) * 5; station <= to; station += 5) assert.ok((light[station / 5] ?? 0) > 0.8, `${name} ${station} ${light[station / 5]}`);
  }
});

test('the edge of a cloud is soft: at top speed the light of the car changes by less than a twentieth from one frame to the next', () => {
  const fastest = 2, light = alongLap(fastest);
  light.forEach((share, i) => assert.ok(!DAYLIGHT(i * fastest) || Math.abs(share - (light[i - 1] ?? share)) < 0.05, `${i * fastest}`));
});

test('the shade falls along the rays of the sun, so a tower and the ground behind it are hit by the same edge', () => {
  for (const [x, z] of [[0, 0], [120, -40], [410, 230], [-75, 310]] as const) for (const high of [6, 30, 80]) {
    const onGround = cloudSunAt(x, 0, z, SUN), above = cloudSunAt(x + (SUN.x / SUN.y) * high, high, z + (SUN.z / SUN.y) * high, SUN);
    assert.ok(Math.abs(onGround - above) < 1e-9, `${x} ${z} ${high}`);
  }
});

test('the shader reads the same numbers', () => {
  for (const value of [CLOUD_SHADE.metres, CLOUD_SHADE.left, CLOUD_SHADE.stretch, ...CLOUD_SHADE.at, ...CLOUD_SHADE.bend, ...CLOUD_SHADE.skew, ...CLOUD_SHADE.edge]) {
    assert.ok(CLOUD_SHADE_GLSL.includes(Number.isInteger(value) ? value.toFixed(1) : String(value)), `${value}`);
  }
});
