import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSE_METRES, MIRAGE_COAST, STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { nightShare } from '../../../sim/mirage/world.ts';
import { buildTrack } from '../../../sim/track.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { FLOWER_BANKS, flowerBanks, withFlowerBanks, type FlowerSpot } from './flower-banks.ts';
import { SHADE_TREES } from './roadside-plants.ts';

const track = buildTrack(MIRAGE_COAST), names = ['grass-a', 'bougain-a', 'scrub-a', 'bougain-b'], wide = Object.keys(PLANT_ROW).length, { hill, sea } = FLOWER_BANKS, all: readonly FlowerSpot[] = [...hill, ...sea], BUSH = { tall: 1.68, parapet: 0.95, wide: 2 } as const;

test('flowers grow in the daylight half of the lap, off the road and never in the tunnel', () => {
  for (const [station, lateral, , scale] of all) {
    assert.ok(station >= 0 && station < COURSE_METRES && nightShare(station) === 0, String(station));
    assert.ok(station < STATION.tunnelFrom - 8 || station > STATION.tunnelTo, `${station} is in the tunnel`);
    assert.ok(Math.abs(lateral) > WIDTH.wall + 1, `${station} stands at ${lateral}`);
    assert.ok(scale > 0.8 && scale < 1.8);
  }
});

test('on the hill they hang from the rim of the rock, on the sea side they look over the wall', () => {
  for (const [station, lateral, rise] of hill) assert.ok(lateral > 14 && rise > 3 && rise < 12, String(station));
  for (const [station, lateral, rise, scale] of sea) assert.ok(lateral < 0 && rise + (BUSH.tall - FLOWER_BANKS.sunk) * scale > BUSH.parapet, `${station} hides behind the wall`);
});

test('they stand in groups with open road between them', () => {
  for (const bank of [hill, sea]) {
    const gaps = bank.map(([station], i) => station - (bank[i - 1]?.[0] ?? station)), groups = gaps.filter((gap) => gap > 15).length + 1;
    assert.ok(gaps.every((gap) => gap >= 0) && groups > 15 && bank.length / groups >= 3, `${groups}`);
  }
  for (const [at, lateral] of SHADE_TREES.spots) for (const [station, own] of sea) assert.ok(Math.hypot(at - station, lateral - own) > 0.6, `${station} grows in a trunk`);
});

test('the same flowers come on every load, are added behind the plants that were there, and need their own kind', () => {
  const plants = flowerBanks(track, names), dress: Dress = { note: { rocks: [], plants: names, houses: [], paints: [], poles: [] }, rocks: new Float32Array(0), plants: new Float32Array(wide), houses: new Float32Array(0), poles: new Float32Array(0) }, joined = withFlowerBanks(track, dress).plants;
  assert.equal(plants.length, all.length * wide);
  assert.deepEqual(plants, flowerBanks(track, names));
  assert.deepEqual(joined.subarray(wide), plants);
  for (let row = 0; row < all.length; row++) assert.ok(names[plants[row * wide + PLANT_ROW.piece] ?? -1]?.startsWith('bougain'));
  assert.equal(flowerBanks(track, ['grass-a']).length, 0);
});
