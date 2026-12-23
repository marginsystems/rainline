import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { seededRandom } from '../random.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { tileAt } from './place.ts';
import { pickSites, SLOPE_PLANTS, slopePlants } from './slope-plants.ts';

const track = buildTrack(MIRAGE_COAST), wide = Object.keys(PLANT_ROW).length;

test('one site at most is picked in each cell', () => {
  const plane = new THREE.PlaneGeometry(40, 40, 40, 40).rotateX(-Math.PI / 2), position = plane.getAttribute('position'), sites = pickSites(position, () => true, 5, 1, seededRandom(1));
  assert.ok(sites.length > 60 && sites.length < 90, String(sites.length));
});

test('slope plants stand on the ground they were picked from, above the sea and off the road', () => {
  const middle = tileAt(track, { station: 246, lateral: -44, y: 0, size: [1, 1, 1] }), land = new THREE.PlaneGeometry(160, 160, 60, 60).rotateX(-Math.PI / 2).translate(middle.x, 9, middle.z), empty = new Float32Array(0);
  const dress: Dress = { note: { rocks: [], plants: ['scrub-a', 'umbrella-a', 'grass-a'], houses: [], paints: [], poles: [] }, rocks: empty, plants: empty, houses: empty, poles: empty }, plants = slopePlants(track, land, dress);
  assert.ok(plants.length / wide > 100, String(plants.length / wide));
  for (let row = 0; row < plants.length; row += wide) assert.ok(Math.abs((plants[row + PLANT_ROW.y] ?? 0) - 9) < 0.5);
  assert.equal(slopePlants(track, land.clone().translate(0, SLOPE_PLANTS.shore - 10, 0), dress).length, 0);
});
