import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { AQUEDUCT, ruinPlace } from './aqueduct.ts';
import { beforeLetters, clearHill, clearPlants, throughHill, throughStone } from './clearings.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { LAUNCH_DAY } from './festa-plan.ts';
import { tileAt } from './place.ts';
import { STATION_GROUND } from './station-ground.ts';

const track = buildTrack(MIRAGE_COAST), wide = Object.keys(PLANT_ROW).length, empty = new Float32Array(0);
const planted = (plants: Float32Array): Dress => ({ note: { rocks: [], plants: ['scrub-a', 'umbrella-a'], houses: [], paints: [], poles: [] }, rocks: empty, plants, houses: empty, poles: empty });
function row(piece: number, station: number, { x, y, z }: { readonly x: number; readonly y: number; readonly z: number }, seed: number): number[] {
  const made = new Array<number>(wide).fill(0);
  made[PLANT_ROW.piece] = piece;
  made[PLANT_ROW.x] = x;
  made[PLANT_ROW.y] = y;
  made[PLANT_ROW.z] = z;
  made[PLANT_ROW.scale] = 1;
  made[PLANT_ROW.station] = station;
  made[PLANT_ROW.seed] = seed;
  return made;
}

test('only what stands in the stone, or a crown that reaches into it, leaves the aqueduct', () => {
  assert.ok(throughStone(-15, 0, 0) && throughStone(16, 2.5, 0) && throughStone(-24, 4, 4));
  assert.ok(!throughStone(-24, 0, 0) && !throughStone(-15, 3.4, 0) && !throughStone(0, 0, 0) && !throughStone(-90, 0, 4));
});

test('trees and shrubs leave the view of the hoarding, grass stays', () => {
  assert.ok(beforeLetters('umbrella-b', 2, 40) && beforeLetters('lucida-a', -3, 8));
  assert.ok(!beforeLetters('grass-a', 0, 8) && !beforeLetters('lucida-a', 0, 40) && !beforeLetters('umbrella-b', 12, 40) && !beforeLetters('cypress-a', 0, -9));
});

test('nothing grows on the terrace of the tracking station, and no pine reaches its dish', () => {
  const { x, y, z, radius, dish } = STATION_GROUND, at = (east: number, up: number): THREE.Vector3 => new THREE.Vector3(x + east, y + up, z), edge = radius + 4;
  const plants = Float32Array.from([...row(0, 300, at(4, -2), 0.1), ...row(1, 300, at(edge, 2), 0.2), ...row(0, 300, at(edge, 2), 0.3), ...row(1, 300, at(dish.reach + 5, 2), 0.4), ...row(1, 300, at(edge + 2, -9), 0.5)]);
  assert.deepEqual([...clearPlants(track, planted(plants)).plants], [...plants.slice(wide * 2)]);
});

test('the plants that stay keep their rows and their order', () => {
  const { from, to } = LAUNCH_DAY.lookout, guests = (from + to) / 2, on = (station: number, lateral: number): THREE.Vector3 => {
    const { x, y, z } = tileAt(track, { station, lateral, y: 0, size: [1, 1, 1] });
    return new THREE.Vector3(x, y, z);
  };
  const plants = Float32Array.from([...row(0, 60, on(60, 30), 0.25), ...row(0, AQUEDUCT.station, new THREE.Vector3(-15, 0, 0).applyMatrix4(ruinPlace(track)), 0.5), ...row(0, guests, on(guests, -15), 0.5), ...row(1, 2100, on(2100, 40), 0.75)]), cleared = clearPlants(track, planted(plants));
  assert.deepEqual([...cleared.plants], [...plants.slice(0, wide), ...plants.slice(wide * 3)]);
  assert.equal(clearPlants(track, cleared), cleared);
});

test('a bush that hangs from the terrace leaves the spot where the raised road would cut through it, and only there', () => {
  assert.ok(throughHill('bougain-b', 13.2, 4.28, 5.3));
  assert.ok(!throughHill('bougain-b', 13.2, 4.28, 2.2) && !throughHill('bougain-b', 13.2, 4.28, 8.7) && !throughHill('bougain-b', 17, 4.28, 5.3) && !throughHill('rooibos-a', 13.2, 4.28, 5.3));
  const hung = (station: number, seed: number): number[] => {
    const { x, z, nx, nz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
    return row(2, station, { x: x + nx * 13.2, y: (track.relief?.height(station, 0, 0) ?? 0) + 4.28, z: z + nz * 13.2 }, seed);
  };
  const { note, ...rest } = planted(Float32Array.from([...hung(110, 0.1), ...hung(137.9, 0.2), ...hung(157.6, 0.3), ...hung(300, 0.4)])), bushes = { ...rest, note: { ...note, plants: [...note.plants, 'bougain-b'] } }, { plants } = clearHill(track, bushes);
  assert.deepEqual([...plants].filter((_, i) => i % wide === PLANT_ROW.seed).map((seed) => Math.round(seed * 10)), [1, 3, 4]);
  assert.equal(clearHill(track, planted(Float32Array.from(row(0, 60, new THREE.Vector3(), 0.1)))).plants.length, wide);
});
