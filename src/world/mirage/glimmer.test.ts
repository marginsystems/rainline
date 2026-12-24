import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { TURN } from '../../../sim/mirage/world.ts';
import { buildTrack } from '../../../sim/track.ts';
import { buildGlimmer, GLIMMER, lampShare, planGlimmer, type Slope } from './glimmer.ts';
import { coarseLocator, LAND } from './ground-plan.ts';
import { RISE_DUST } from './rise-dust.ts';
import { planBulbs, STREET_BULBS } from './street-bulbs.ts';

const WIDE = 800, STEP = 40, RISE = 9, track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track);

interface Tile {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly foot: number;
}

const tiles = (size: number, foot: (tile: number) => number): Tile[] => {
  const row = WIDE * 2 / size;
  return Array.from({ length: row * row }, (_, i) => ({ x: i % row * size - WIDE, z: Math.floor(i / row) * size - WIDE, size, foot: foot(i) }));
};
const slopeOf = (list: readonly Tile[], rise = 0): Slope => ({
  corners: list.flatMap(({ x, z, size, foot }) => [0, 1, 2, 3].flatMap((k) => [x + (k & 1) * size, foot + rise * ((k & 1) + (k >> 1)), z + (k >> 1) * size])),
  faces: list.flatMap((_, i) => [0, 1, 2, 1, 3, 2].map((k) => i * 4 + k)),
});
const land = tiles(STEP, (i) => 30 + 45 * Math.sin(i * 0.7)), { places, tones, levels, wakes } = planGlimmer(track, slopeOf(land, RISE));

test('every night lamp stands on the real land or beside the road, never in the air', () => {
  assert.ok(places.length > 1000);
  assert.deepEqual([tones.length, levels.length, wakes.length], [places.length, places.length, places.length]);
  for (const [x, y, z] of places) {
    const { station, lateral } = locate(x, z), foot = y - GLIMMER.lift, tile = land[Math.floor((z + WIDE) / STEP) * WIDE * 2 / STEP + Math.floor((x + WIDE) / STEP)];
    const atRoad = lateral < (GLIMMER.kerb + GLIMMER.reach.coast) / 2, ground = atRoad || !tile ? roadLift(station) : tile.foot + RISE * ((x - tile.x) / STEP + (z - tile.z) / STEP);
    assert.ok(Math.abs(foot - ground) < (atRoad ? 0.8 : 0.01), `${x.toFixed(0)}, ${z.toFixed(0)}: ${foot.toFixed(1)} m on ${ground.toFixed(1)} m`);
  }
});

test('no night lamp stands in the sea', () => {
  assert.ok(places.every(([, y]) => y - GLIMMER.lift > LAND.seaLevel));
});

test('the lights thin out from the houses at the foot of the slope up to the ridge', () => {
  const heights = [30, 75, 120, 165, 205], slope = planGlimmer(track, slopeOf(tiles(STEP, (i) => heights[i * 7 % heights.length] ?? 0))).places, counts = heights.map((height) => slope.filter(([, y]) => Math.abs(y - GLIMMER.lift - height) < 0.01).length);
  counts.forEach((count, i) => assert.ok(count > 0 && count < (counts[i - 1] ?? Infinity) * 0.9, counts.join(' ')));
  assert.ok((counts.at(-1) ?? 0) * 8 < (counts[0] ?? 0), counts.join(' '));
});

test('the lights follow the ground and not the size of its triangles, or a finely cut strip stands out as a bright band', () => {
  const flat = (): number => 30, coarse = tiles(STEP, flat), mixed = [...coarse.filter(({ x }) => x < 0), ...tiles(STEP / 4, flat).filter(({ x }) => x >= 0)];
  const [even, uneven] = [coarse, mixed].map((list) => {
    const slope = planGlimmer(track, slopeOf(list)).places;
    return slope.filter(([x]) => x < 0).length / slope.length;
  });
  assert.ok(Math.abs((even ?? 0) - (uneven ?? 1)) < 0.04, `${even} ${uneven}`);
});

test('no land means no lamp in the air, only the ones beside the road', () => {
  assert.ok(planGlimmer(track, { corners: [], faces: [] }).places.every(([x, , z]) => locate(x, z).lateral < GLIMMER.reach.coast));
});

test('a few hill lights are strong and most are faint', () => {
  const sorted = [...levels].sort((a, b) => a - b), at = (share: number): number => sorted[Math.floor(sorted.length * share)] ?? 0;
  assert.ok(at(0.95) > at(0.2) * 6 && at(0.5) < 0.6, `${at(0.2)} ${at(0.5)} ${at(0.95)}`);
});

test('hill lights run from amber to a cool white and never take a colour of their own', () => {
  for (const [red, green, blue] of GLIMMER.tones) assert.ok(green >= Math.min(red, blue) && green <= Math.max(red, blue) && Math.min(red, green, blue) > 0.2, `${red} ${green} ${blue}`);
  assert.ok(tones.every((tone) => tone >= 0 && tone < GLIMMER.tones.length));
});

test('the hill lights only come on when it is dark, one after another and none in a single frame', () => {
  const { from, until } = GLIMMER.wakes, frame = 1 / (TURN.nightTo - TURN.nightFrom), lit = (night: number): number[] => wakes.map((wake) => lampShare(wake, night));
  assert.ok(from >= 0.55 && until <= 0.95 && wakes.every((wake) => wake >= 0 && wake <= 1));
  assert.ok(lit(from).every((share) => share === 0) && lit(until).every((share) => share > 0.999));
  for (let night: number = from; night < until; night += frame) {
    const now = lit(night), next = lit(night + frame), started = now.filter((share, i) => share === 0 && (next[i] ?? 0) > 0).length;
    assert.ok(started < wakes.length * 0.08, `${started} lamps start at ${night.toFixed(3)}`);
    assert.ok(now.every((share, i) => (next[i] ?? 0) - share < 0.08), `a lamp jumps at ${night.toFixed(3)}`);
  }
});

test('the strings of bulbs in the street share the draw of the hill lights and keep their own small size', () => {
  const { geometry } = buildGlimmer(track, new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)).setIndex([0, 1, 2]), () => 1080).points, sizes = [...geometry.getAttribute('aSize').array], strung = planBulbs(track).length;
  assert.equal(sizes.length, geometry.getAttribute('position').count);
  assert.equal(sizes.length, geometry.getAttribute('aTone').count);
  assert.equal(sizes.filter((metres) => Math.abs(metres - STREET_BULBS.metres) < 1e-6).length, strung);
  assert.ok(STREET_BULBS.metres < 1 && GLIMMER.metres >= 1, 'only the hill lights fade away close to the car');
});

test('the hill lights are out by day and are drawn before the dust, so a cloud in front of them hides them', () => {
  const view = buildGlimmer(track, new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)).setIndex([0, 1, 2]), () => 1080), { curtains, puffs } = RISE_DUST.order;
  assert.ok(view.points.renderOrder < Math.min(curtains, puffs));
  const seen = [0, 0.3, GLIMMER.wakes.from, 0.7, 1].map((night) => {
    view.update(night);
    return view.points.visible;
  });
  assert.deepEqual(seen, [false, false, false, true, true]);
});
