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
import { bedDepth, depthAt, FRAGMENT, plannedShore, quayBlock, shoreMaps, WATER, WATER_MOODS, waterDefines, wavePixels, waveTile } from './water.ts';
import { MIRAGE_SKY } from './sky.ts';

test('the sea bed falls away from the quay without a step', () => {
  const depth = (lateral: number): number => bedDepth({ station: 1200, lateral }, 0, 0);
  for (let lateral = WATER.shoreLaterals[0]; lateral > -60; lateral -= 0.1) assert.ok(Math.abs(depth(lateral - 0.1) - depth(lateral)) < 0.4, `${lateral.toFixed(1)} ${depth(lateral)} ${depth(lateral - 0.1)}`);
  assert.equal(depth(-60), LAND.seaLevel - LAND.seabed);
});

test('the planned shore, the real one and the way to it travel side by side in one map', () => {
  const maps = shoreMaps(Uint8Array.of(1, 2, 3, 4), Uint8Array.of(7, 8, 9, 6));
  assert.deepEqual([0, 1, 2, 3].map((i) => [maps[i * 4], maps[i * 4 + 1]]), [[1, 7], [2, 8], [3, 9], [4, 6]]);
  assert.ok([0, 1, 2, 3].every((i) => maps[i * 4 + 2] === 255));
  assert.throws(() => shoreMaps(new Uint8Array(4), new Uint8Array(9)));
});

test('gusts and calms change the open sea by day only, and gently in tone', () => {
  const { force, body, sky } = WATER.gust;
  assert.ok(force.day[1] > force.day[0] * 2 && force.day[1] < 1.3);
  for (const [calm, blown] of [body.day, sky]) assert.ok(calm > blown && calm / blown < 1.6);
  assert.ok(FRAGMENT.includes('breeze, open), uCoastal);') && FRAGMENT.includes('uCoastal * open);'));
});

test('the sea turns from sand over green to a deep blue, and none of it is loud', () => {
  const { sea, blue, green, sand, weed } = WATER.coast.colours, bright = (colour: readonly number[]): number => Math.max(...colour);
  assert.ok(bright(sand) > bright(green) && bright(green) > bright(sea) && bright(weed) < bright(green) && bright(sand) < 0.2);
  assert.ok(blue[2] > blue[1] * 1.5 && sand[1] / sand[0] < 3.2);
  for (const colour of [sea, blue, green]) assert.ok(bright(colour) / Math.min(...colour) < 6.5, 'a sea under a pale sky holds a little of every colour');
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
  const { slopes } = waveTile(WATER.waveTexture), wind = [Math.cos(WATER.windAngle), Math.sin(WATER.windAngle)] as const;
  let along = 0, across = 0;
  for (let i = 0; i < slopes.length; i += 2) {
    const x = slopes[i] ?? 0, z = slopes[i + 1] ?? 0;
    along += (x * wind[0] + z * wind[1]) ** 2;
    across += (z * wind[0] - x * wind[1]) ** 2;
  }
  assert.ok(along > across * 2, `${along} ${across}`);
});

test('the waves stand up to narrow crests over wide troughs, and their slopes are the slopes of their heights', () => {
  const size = 128, { slopes, heights } = waveTile(size), step = Math.PI * 2 / size, mean = heights.reduce((sum, height) => sum + height, 0) / heights.length;
  let square = 0, cube = 0;
  for (const height of heights) {
    square += (height - mean) ** 2 / heights.length;
    cube += (height - mean) ** 3 / heights.length;
  }
  assert.ok(cube / square ** 1.5 > 0.12, String(cube / square ** 1.5));
  for (let i = 0; i < size * size; i += 131) {
    const row = Math.floor(i / size), column = i % size, at = (c: number): number => heights[row * size + ((c + size) % size)] ?? 0;
    assert.ok(Math.abs((slopes[i * 2] ?? 0) - (at(column + 1) - at(column - 1)) / (2 * step)) < 1e-3);
  }
});

test('one picture holds the slopes and the heights of the waves, with room above the highest crest', () => {
  const pixels = wavePixels(64), channel = (k: number): number[] => Array.from({ length: 64 * 64 }, (_, i) => pixels[i * 4 + k] ?? 0);
  for (const k of [0, 1, 2]) {
    const values = channel(k);
    assert.ok(Math.min(...values) < 90 && Math.max(...values) > 165);
    assert.ok(values.filter((value) => value === 0 || value === 255).length < values.length / 200);
  }
});

test('only the sea around the camera stands up, by day, and the far view keeps its calm', () => {
  const { metres, waves, least, reach, body, hidden, sky } = WATER.near;
  assert.ok(metres[0] >= 20 && metres[1] <= 120 && least < 1 && reach < 2);
  assert.equal(waves.length, WATER.layers.length);
  assert.ok(waves.every((gain) => gain >= 1 && gain < 3));
  assert.ok(body.trough < 0.5 && body.crest > 1 && body.least < 0.5);
  assert.ok(hidden > 0 && hidden < 0.12);
  assert.ok(sky.colour[0] < sky.colour[1] / 2 && sky.colour[1] < sky.colour[2] && sky.share > 0.6 && sky.share < 1);
  assert.match(FRAGMENT, /normal = normalize\(normal \+ view \* max\([^;]*\) \* 2\.0 \* close\);/);
  assert.match(FRAGMENT, /float close = \(1\.0 - smoothstep\([^)]*away\)\) \* uCoastal;/);
  const inside = FRAGMENT.slice(FRAGMENT.indexOf('float heaveAt('), FRAGMENT.indexOf('vec2 swellAt('));
  assert.ok(inside.includes('textureLod(') && !inside.includes('texture2D('));
  assert.deepEqual([waterDefines({ touch: false }), waterDefines({ touch: true })], [{ LEANS: '' }, {}]);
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
