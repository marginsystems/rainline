import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { ROAD } from '../road-material.ts';
import { lendLight, prepareLight } from './baked.ts';
import { onMain } from './divider.ts';
import { ROAD_SPREAD } from './ground.ts';
import { edgeCorners, paintOf, roadOf, roadPatch, ROAD_PATCH } from './road-patch.ts';

const { track } = BAKE_WORLD, road = roadOf(track);

test('the road lends its edge in the order the car meets it', () => {
  assert.ok(road);
  const edge = edgeCorners(track, road, 1250, 1290), position = road.geometry.getAttribute('position');
  assert.ok(edge.length >= 19, `${edge.length}`);
  edge.forEach(({ index, station }, i) => {
    const [x, , z] = onMain(track, station, ROAD_PATCH.edge);
    assert.ok(station >= 1250 && station <= 1290 && station > (edge[i - 1]?.station ?? 0));
    assert.ok(Math.hypot(position.getX(index) - x, position.getZ(index) - z) < 0.02, `${station}`);
  });
});

test('a patch is made of the road it is laid beside and goes on where that ends', () => {
  assert.ok(road);
  const edge = edgeCorners(track, road, 1250, 1290), rows = [1260, 1262, 1264].map((station) => [12.5, 14].map((lateral) => ({ station, lateral, at: onMain(track, station, lateral), light: 1 })));
  const patch = roadPatch(track, road, rows, edge), { geometry } = patch, own: THREE.BufferGeometry = road.geometry, position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), index = geometry.getIndex();
  assert.equal(patch.material, road.material);
  assert.equal(patch.layers.mask, road.layers.mask);
  for (const name of ['position', 'normal', 'uv', 'aRaceLine', 'aStation']) assert.equal(geometry.getAttribute(name).itemSize, own.getAttribute(name).itemSize, name);
  assert.ok(index && index.count === 12);
  assert.ok(Math.abs(uv.getY(0) * ROAD.tileMetres - track.length - 1260) < 0.001 && Math.abs(uv.getX(1) * ROAD.tileMetres - 14) < 0.001);
  const raced = geometry.getAttribute('aRaceLine');
  assert.ok(Math.abs(raced.getX(1) - raced.getX(0) - 1.5) < 0.001 && raced.getY(0) === raced.getY(1));
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    assert.ok(b.fromBufferAttribute(position, index.getX(i + 1)).sub(a).cross(c.fromBufferAttribute(position, index.getX(i + 2)).sub(a)).y > 0, `${i}`);
  }
});

test('a patch laid on the road itself takes the light of the corner below it, not that of the edge', () => {
  assert.ok(road && paintOf(track));
  const wide = ROAD_SPREAD.length, edge = edgeCorners(track, road, 1250, 1290), first = edge[4], place = road.geometry.getAttribute('position');
  assert.ok(first);
  const rows = [first.station, first.station + 2].map((station) => ROAD_SPREAD.map((lateral, k) => ({ station, lateral, at: onMain(track, station, lateral), light: 1, beside: k - wide + 1 })));
  const patch = roadPatch(track, road, rows, edge);
  prepareLight([{ mesh: road, taker: { key: 'road' }, slots: place.count }]);
  const given = road.geometry.getAttribute('aBakeDay');
  given.array.forEach((_, i, bytes) => { Object.assign(bytes, { [i]: i % 251 }); });
  lendLight(patch);
  const lent = patch.geometry.getAttribute('aBakeDay');
  ROAD_SPREAD.forEach((lateral, k) => {
    const below = first.index - wide + 1 + k, [x, , z] = onMain(track, first.station, lateral);
    assert.ok(Math.hypot(place.getX(below) - x, place.getZ(below) - z) < 0.02, `${lateral}`);
    assert.equal(lent.getX(k), given.getX(below));
  });
});
