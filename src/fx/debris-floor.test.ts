import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { deckHeight, MIRAGE_COAST, roadLift, SPAN } from '../../sim/mirage/course.ts';
import { buildTrack, COAST_HIGHWAY, pointOnTrack } from '../../sim/track.ts';
import { debrisFloor } from './debris-floor.ts';
import { Debris } from './debris.ts';

const track = buildTrack(MIRAGE_COAST), indexAt = (station: number): number => track.samples.findIndex((sample) => sample.s >= station);

test('debris rests on the deck it lies on and on the climbing road', () => {
  const bridge = indexAt(1560), climb = indexAt(2375), on = pointOnTrack(track, bridge, 3), up = pointOnTrack(track, climb, -4);
  assert.ok(Math.abs(debrisFloor(track, bridge)(on.x, on.z) - deckHeight(track.samples[bridge]?.s ?? 0)) < 0.05);
  assert.ok(Math.abs(debrisFloor(track, climb)(up.x, up.z) - roadLift(track.samples[climb]?.s ?? 0)) < 0.05);
  assert.equal(debrisFloor(buildTrack(COAST_HIGHWAY), 0)(0, 0), 0);
});

test('debris thrown over the side of the bridge falls past the deck', () => {
  const index = indexAt(1560), rail = pointOnTrack(track, index, SPAN.halfWidth), sample = track.samples[index], debris = new Debris();
  assert.ok(sample);
  debris.spawn(rail.x, SPAN.height + 0.5, rail.z, sample.nx, sample.nz, 14, 6, [new THREE.Color(0xffffff)], debrisFloor(track, index));
  for (let i = 0; i < 120; i++) debris.update(1 / 60);
  const matrix = new THREE.Matrix4(), heights = Array.from({ length: debris.object.count }, (_, i) => {
    debris.object.getMatrixAt(i, matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix).y;
  });
  assert.ok(Math.min(...heights) < 0, heights.join(' '));
});
