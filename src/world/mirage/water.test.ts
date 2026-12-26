import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { waterScale } from '../../render/quality/water-scale.ts';
import { tierAt } from '../../render/quality.ts';
import { DAY_SKY } from './day-sky.ts';
import { hazeAt } from './finish.ts';
import { coarseLocator, LAND } from './ground-plan.ts';
import { HARBOUR, harbourPlace } from './harbour.ts';
import { bedDepth, depthAt, FRAGMENT, plannedShore, quayBlock, shoreMaps, WATER, WATER_MOODS, waveSlopes } from './water.ts';
import { MIRAGE_SKY } from './sky.ts';

test('the sea bed falls away from the quay without a step', () => {
  const depth = (lateral: number): number => bedDepth({ station: 1200, lateral }, 0, 0);
  for (let lateral = WATER.shoreLaterals[0]; lateral > -60; lateral -= 0.1) assert.ok(Math.abs(depth(lateral - 0.1) - depth(lateral)) < 0.4, `${lateral.toFixed(1)} ${depth(lateral)} ${depth(lateral - 0.1)}`);
  assert.equal(depth(-60), LAND.seaLevel - LAND.seabed);
});

test('the planned and the real shore travel side by side in one map', () => {
  assert.deepEqual([...shoreMaps(Uint8Array.of(1, 2, 3), Uint8Array.of(7, 8, 9))], [1, 7, 2, 8, 3, 9]);
  assert.throws(() => shoreMaps(new Uint8Array(4), new Uint8Array(9)));
});

test('the shore map gives the depth of the water in metres at any place', () => {
  const size = WATER.shoreTexture, shore = new Uint8Array(size * size), cell = WATER.shoreHalf * 2 / size;
  shore[3 * size + 5] = 255;
  assert.equal(depthAt(shore, 5.5 * cell - WATER.shoreHalf, 3.5 * cell - WATER.shoreHalf), WATER.shoreDepth);
  assert.equal(depthAt(shore, 6.5 * cell - WATER.shoreHalf, 3.5 * cell - WATER.shoreHalf), 0);
  assert.equal(depthAt(shore, -WATER.shoreHalf * 4, WATER.shoreHalf * 4), 0);
});

test('the night sea follows the real coast on the land side and keeps the planned quay on the sea side', () => {
  const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), size = WATER.shoreTexture, across = (cell: number): number => ((cell + 0.5) / size * 2 - 1) * WATER.shoreHalf;
  const dry = plannedShore(track, new Uint8Array(size * size)), wet = plannedShore(track, new Uint8Array(size * size).fill(255));
  for (let i = 0; i < wet.length; i += 97) assert.equal(wet[i], locate(across(i % size), across(Math.floor(i / size))).lateral > 0 ? 255 : dry[i]);
});

test('the sea never asks for a finer picture than its mirror holds', () => {
  assert.ok(FRAGMENT.includes('uniform float uMirrorLevel;'));
  assert.ok(FRAGMENT.includes(`mip = max(0.0, mix(${WATER.mips.join(', ')}, far) + uMirrorLevel);`));
});

test('on Ultra the mirror holds the finest step the sea reads, and nothing it could never show', () => {
  const held = waterScale(tierAt(0)), read = 2 ** -Math.min(...WATER.mips);
  assert.ok(held >= read && held / 2 < read, String([held, read]));
});

test('by day the sea mirrors every cloud but not the disc of the sun, whose path is drawn on its own', () => {
  const { day, night } = WATER.brightest, clouds = DAY_SKY.tone.most * Math.max(...MIRAGE_SKY.dayTint);
  assert.ok(day > clouds && day < DAY_SKY.sun.bright && night > 4 * day, `${clouds} ${day} ${night}`);
  assert.ok(FRAGMENT.includes(`vec3(mix(${night.toFixed(1)}, ${day.toFixed(1)}, uCoastal))`));
});

test('the water knows the block of the quay that stands in it', () => {
  const track = buildTrack(MIRAGE_COAST), { place } = harbourPlace(track), { at: [x, z, long, deep], way } = quayBlock(track), { quay, lateral: [from, to] } = HARBOUR;
  const away = (lateral: number, back: number): number => {
    const [px, pz] = place(lateral, back), dx = px - x, dz = pz - z;
    return Math.hypot(Math.max(Math.abs(dx * way[0] + dz * way[1]) - long, 0), Math.max(Math.abs(dz * way[0] - dx * way[1]) - deep, 0));
  };
  const front = quay.back - quay.deep / 2;
  assert.ok(Math.abs(Math.hypot(...way) - 1) < 1e-6);
  for (const lateral of [from, (from + to) / 2, to]) for (const metres of [0, 3, 20]) assert.ok(Math.abs(away(lateral, front - metres) - metres) < 1e-6);
  assert.equal(away((from + to) / 2, quay.back), 0);
});

test('the waves run with one wind', () => {
  const slopes = waveSlopes(64), wind = [Math.cos(WATER.windAngle), Math.sin(WATER.windAngle)] as const;
  let along = 0, across = 0;
  for (let i = 0; i < slopes.length; i += 2) {
    const x = slopes[i] ?? 0, z = slopes[i + 1] ?? 0;
    along += (x * wind[0] + z * wind[1]) ** 2;
    across += (z * wind[0] - x * wind[1]) ** 2;
  }
  assert.ok(along > across * 2, `${along} ${across}`);
});

test('the glitter of the sun is held below white and the shader holds plain numbers only', () => {
  assert.ok(WATER.glow.day < 1 && WATER.glow.day < WATER.glow.dark);
  assert.doesNotMatch(FRAGMENT, /undefined|NaN|Infinity|\[object|\bcast\b/);
});

test('by day the sea is dark enough to show the mirrored town, and never turquoise', () => {
  const { deep, shallow } = WATER_MOODS.day, stone = HARBOUR.stone;
  for (const colour of [deep, shallow]) assert.ok(Math.max(...colour) < Math.min(...stone) / 5, colour.join(' '));
  assert.ok(deep[2] > deep[1] && deep[1] > deep[0] * 4, deep.join(' '));
});

test('the harbour is calmer than the open bay, by day more than by night', () => {
  const { force, swell } = WATER.lee;
  assert.ok(force.day < force.night && force.night < 1 && swell < 1);
});

test('by day the sea fades in the same haze as the land behind it, and the night keeps its own air', () => {
  const air = FRAGMENT.slice(FRAGMENT.indexOf('if (uTurn < 1.0)'));
  assert.ok(air.includes(hazeAt('vPlace')) && air.includes('mix(gl_FragColor.rgb, nightAir, uTurn)'));
  for (const name of ['uTurn', 'uShade', 'uDayWay']) assert.equal(FRAGMENT.split(` ${name};`).length, 2, name);
});

test('foam lies only on the shallow edge of the bay, never in stripes across it', () => {
  const { deep, ragged, wash, gain } = WATER.surf;
  assert.ok(deep * (0.62 + 0.57 * ragged) < 1 && wash * gain < 0.5);
});
