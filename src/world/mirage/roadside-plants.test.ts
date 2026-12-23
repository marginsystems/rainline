import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { EDGE_PLANTS, edgePlants, seaFall, withEdgePlants } from './roadside-plants.ts';

const track = buildTrack(MIRAGE_COAST), names = ['grass-a', 'grass-b', 'straw-a', 'scrub-a', 'lucida-a', 'rooibos-a', 'cypress-a'], wide = Object.keys(PLANT_ROW).length;

test('only soft grass grows where a car can drive', () => {
  for (const { kinds, lateral } of EDGE_PLANTS.banks) {
    const nearest = Math.min(...lateral.map(Math.abs));
    assert.ok(nearest > WIDTH.road + 0.5, `${kinds.join()} ${nearest}`);
    if (nearest < WIDTH.wall) assert.ok(kinds.every((kind) => kind === 'grass' || kind === 'straw'), kinds.join());
  }
});

test('the edge plants are the same on every load and only use kinds that exist', () => {
  const plants = edgePlants(track, names);
  assert.ok(plants.length / wide > 2500, String(plants.length / wide));
  assert.deepEqual(plants, edgePlants(track, names));
  for (let row = 0; row < plants.length / wide; row++) {
    const name = names[plants[row * wide + PLANT_ROW.piece] ?? -1];
    assert.ok(name && !name.startsWith('cypress'), String(name));
    assert.ok([PLANT_ROW.x, PLANT_ROW.y, PLANT_ROW.z, PLANT_ROW.scale].every((field) => Number.isFinite(plants[row * wide + field])));
  }
  assert.equal(edgePlants(track, ['cypress-a']).length, 0);
});

test('the scattered plants keep their rows when the edge is added', () => {
  const empty = new Float32Array(0), dress: Dress = { note: { rocks: [], plants: names, houses: [], paints: [], poles: [] }, rocks: empty, plants: Float32Array.from({ length: wide * 2 }, (_, i) => i), houses: empty, poles: empty };
  assert.deepEqual(withEdgePlants(track, dress).plants.slice(0, wide * 2), dress.plants);
});

test('the ground behind the sea wall falls away from the road', () => {
  assert.ok(Math.abs(seaFall(-12, 0.4)) < 1e-9);
  assert.ok(seaFall(-15, 0.4) < seaFall(-13, 0.4));
  assert.ok(Math.abs(seaFall(14, 0.4)) < 1e-9);
});
