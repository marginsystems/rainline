import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, STATION } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { coarseLocator, groundAt } from './ground-plan.ts';
import { atMouth, inWorld, mouthMatrix, mouths } from './mouth.ts';

const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), ends = mouths(track);

test('both mouths look out of the tunnel, with the sea on the side they name', () => {
  assert.deepEqual(ends.map(({ station }) => station), [STATION.tunnelFrom, STATION.tunnelTo]);
  for (const mouth of ends) {
    const [x, , z] = inWorld(mouth, [0, 0, 20]), station = locate(x, z).station;
    assert.ok(station < STATION.tunnelFrom || station > STATION.tunnelTo, String(station));
    const height = (flank: number): number => {
      const [sx, , sz] = inWorld(mouth, [flank * mouth.sea, 0, 12]);
      return groundAt(locate(sx, sz), sx, sz);
    };
    assert.ok(height(40) < height(-40) - 8, `${height(40)} ${height(-40)}`);
  }
});

test('a point goes to the world and back, and the frame is never a mirror image', () => {
  for (const mouth of ends) {
    const place = inWorld(mouth, [3, 2, 1.6]), back = atMouth(mouth, ...place), matrix = mouthMatrix(mouth);
    [3, 2, 1.6].forEach((value, i) => assert.ok(Math.abs((back[i] ?? NaN) - value) < 1e-9));
    assert.ok(new THREE.Vector3(3, 2, 1.6).applyMatrix4(matrix).distanceTo(new THREE.Vector3(...place)) < 1e-9);
    assert.ok(Math.abs(matrix.determinant() - 1) < 1e-9);
  }
});
