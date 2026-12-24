import assert from 'node:assert/strict';
import { test } from 'node:test';
import { smoothstep } from '../../../sim/math.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { hillTop, NIGHT_HILLS, NIGHT_HILLS_GLSL, townCloud, townSky } from './night-hills.ts';
import { NIGHT_SKY, SKY_GLSL } from './sky.ts';

const { town, sky, far, near, windows, roads } = NIGHT_HILLS, WHOLE = /(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g;

const skyAt = (up: number): readonly [number, number, number] => {
  const low = (1 - up) ** 4, part = (i: 0 | 1 | 2): number => sky.high[i] + (sky.low[i] - sky.high[i]) * low + sky.glow[i] * Math.exp(-up * sky.fall);
  return [part(0), part(1), part(2)];
};

test('the sky over the night city runs from a warm horizon to a dark blue and never through violet', () => {
  let before = Infinity;
  for (let up = 0; up <= 1; up += 0.01) {
    const [red, green, blue] = skyAt(up), light = red * 0.2126 + green * 0.7152 + blue * 0.0722;
    assert.ok(green >= Math.min(red, blue) * 0.99, `${up.toFixed(2)}: ${red} ${green} ${blue}`);
    assert.ok(light < before, up.toFixed(2));
    before = light;
  }
  const [red, , blue] = skyAt(0), top = skyAt(1);
  assert.ok(red > blue && top[2] > top[0] * 2);
  assert.ok(sky.high[2] / sky.high[0] < NIGHT_SKY.high[2] / NIGHT_SKY.high[0] && sky.high[2] < NIGHT_SKY.high[2], 'darker and less blue than the open sky');
});

test('the lit slopes stand behind the towers and leave the sky open above them', () => {
  assert.ok(near.top < far.top && hillTop(near) < hillTop(far));
  assert.ok(far.top > 0.14 && hillTop(far) < 0.32);
  for (const { swells } of [far, near]) for (const [count] of swells) assert.ok(Number.isInteger(count), 'a ridge closes without a step');
  for (const [often] of roads.waves) assert.ok(Number.isInteger(often));
  assert.ok(Number.isInteger(windows.quarter.around), 'the quarters meet where the way round the horizon ends');
});

test('a far light never shrinks under a pixel and never touches the edge of its cell', () => {
  assert.ok(windows.least * 2 > 1.5);
  for (const cell of [windows.far.cell, windows.near.cell, windows.far.fine, windows.near.fine]) assert.ok((0.5 - windows.jitter / 2) * cell > windows.size * 0.85, String(cell));
  assert.match(NIGHT_HILLS_GLSL, /float radius = max\(0\.00072, pixel \* 0\.95\)/);
  assert.match(NIGHT_HILLS_GLSL, /float hillLeast = hillPixel \/ stands;/);
  for (const [call] of NIGHT_HILLS_GLSL.matchAll(/slope \+= .*;/g)) assert.ok(!call.includes('hillPixel'), 'a light on a sinking slope is still a pixel tall');
  for (const { tilt: [x, y] } of [windows.far, windows.near]) assert.ok(Math.abs(Math.hypot(x, y) - 1) < 0.002 && Math.abs(x * y) > 0.3);
});

test('the slopes stand still over the city streets and are gone before the car jumps from the bridge', () => {
  const track = buildTrack(MIRAGE_COAST), share = (station: number): number => {
    const { x, z } = sampleAt(track, station);
    return 1 - smoothstep(...town.reach, Math.hypot(x - town.at[0], z - town.at[1]));
  };
  for (let station = 860; station <= 1090; station++) assert.equal(share(station), 1, String(station));
  for (let station = 1300; station <= 1530; station++) assert.equal(share(station), 0, String(station));
  for (let station = 640; station < 1530; station++) assert.ok(Math.abs(share(station + 1) - share(station)) < 0.03, String(station));
});

test('the light that shines on the world keeps the old night sky', () => {
  assert.ok(SKY_GLSL.fragment.includes('inTown = uProbe > 0.5 ? 0.0 : townShare(cameraPosition)'));
  assert.ok(townSky('colour', 'low4', 'dir.y').endsWith(', inTown)') && townCloud.endsWith('* inTown'));
  assert.deepEqual([NIGHT_HILLS_GLSL, townSky('colour', 'low4', 'dir.y'), townCloud].flatMap((text) => text.match(WHOLE) ?? []), []);
});
