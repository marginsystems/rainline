import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, STATION } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { headwall } from './coast.ts';

const track = buildTrack(MIRAGE_COAST);

test('both tunnel ends show their outer face, whichever way they look', () => {
  for (const [station, facing] of [[STATION.tunnelFrom, 1], [STATION.tunnelTo, -1]] as const) {
    const wall = headwall(track, station, facing), position = wall.getAttribute('position'), normal = wall.getAttribute('normal');
    const triangle = new THREE.Triangle(), face = new THREE.Vector3(), said = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 3) {
      triangle.setFromAttributeAndIndices(position, i, i + 1, i + 2);
      if (triangle.getArea() < 1e-6) continue;
      assert.ok(triangle.getNormal(face).dot(said.fromBufferAttribute(normal, i)) > 0.9, `${station} triangle ${i / 3}`);
    }
  }
});
