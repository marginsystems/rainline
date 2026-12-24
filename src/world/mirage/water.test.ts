import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { DAY_SKY } from './day-sky.ts';
import { coarseLocator, LAND } from './ground-plan.ts';
import { bedDepth, depthAt, drawnLevel, FRAGMENT, plannedShore, shoreMaps, WATER } from './water.ts';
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
  assert.ok(Math.min(...WATER.mips.map(drawnLevel)) >= 0);
  assert.equal(drawnLevel(WATER.mips[1]), WATER.mips[1] - 1);
});

test('by day the sea mirrors every cloud but not the disc of the sun, whose path is drawn on its own', () => {
  const { day, night } = WATER.brightest, clouds = DAY_SKY.tone.most * Math.max(...MIRAGE_SKY.dayTint);
  assert.ok(day > clouds && day < DAY_SKY.sun.bright && night > 4 * day, `${clouds} ${day} ${night}`);
  assert.ok(FRAGMENT.includes(`vec3(mix(${night.toFixed(1)}, ${day.toFixed(1)}, uCoastal))`));
});
