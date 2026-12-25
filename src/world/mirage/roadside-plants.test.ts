import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { seededRandom } from '../random.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { LAUNCH_DAY, planPoles } from './festa-plan.ts';
import { COAT } from './flora-coat.ts';
import { EDGE_PLANTS, edgePlants, quietSeed, seaFall, SHADE_TREES, shadeTrees, withEdgePlants } from './roadside-plants.ts';
import { DAY } from './sky.ts';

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

test('the plants of the verge take the quiet colours, neither khaki nor bright', () => {
  const random = seededRandom(5), { kind, bright } = EDGE_PLANTS.quiet;
  for (let i = 0; i < 300; i++) {
    const seed = quietSeed(random), hue = seed * COAT.lots[0] % 1, light = seed * COAT.lots[1] % 1;
    assert.ok(hue > kind[0] && hue < kind[1] && light > bright[0] && light < bright[1], `${seed}`);
  }
  assert.ok(kind[1] < COAT.kinds.driesFrom[1]);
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

test('the pines on the sea side stand clear of cars, flags and the banner', () => {
  const masts = [...planPoles().filter(({ side }) => side < 0).map(({ station }) => station), ...LAUNCH_DAY.overhead.map(({ station }) => station)];
  for (const [station, lateral] of SHADE_TREES.spots) {
    assert.ok(lateral < -WIDTH.wall - 1.5, `${station} ${lateral}`);
    assert.ok(masts.every((mast) => Math.abs(mast - station) > 7), String(station));
    assert.ok(station < LAUNCH_DAY.lookout.from || station > LAUNCH_DAY.lookout.to + 10, String(station));
  }
});

test('by day the crown of each of these pines throws its shade onto the road', () => {
  const rows = shadeTrees(track, ['grass-a', 'umbrella-a', 'umbrella-b']), [sunX, sunY, sunZ] = DAY.sun, crown = 9.4;
  assert.equal(rows.length / wide, SHADE_TREES.spots.length);
  assert.equal(shadeTrees(track, ['grass-a']).length, 0);
  for (const [i, [station, lateral, scale]] of SHADE_TREES.spots.entries()) {
    const frame = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), high = crown * scale + seaFall(lateral, SHADE_TREES.fall) - SHADE_TREES.sunk, across = lateral - (sunX * frame.nx + sunZ * frame.nz) / sunY * high;
    assert.ok(Math.abs(across) < WIDTH.road, `${station}: ${across}`);
    assert.ok([1, 2].includes(rows[i * wide + PLANT_ROW.piece] ?? 0) && rows[i * wide + PLANT_ROW.station] === station);
  }
});
