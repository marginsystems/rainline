import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { test } from 'node:test';
import { buildTrack, COAST_HIGHWAY, locate, sampleAt } from '../../../sim/track.ts';
import { coastLandmarks } from './landmarks.ts';
import { COAST, hillHeight, sectionOf, spansOf } from './plan.ts';

interface RidgeFile {
  meshes: { primitives: { attributes: { POSITION: number } }[] }[];
  accessors: { min: [number, number, number]; max: [number, number, number] }[];
}

test('the scans clear the highway and the pines meet the hillside', () => {
  const track = buildTrack(COAST_HIGHWAY);
  const coast = spansOf(track).find(({ section }) => section === 'coast');
  assert.ok(coast);
  for (const spot of coastLandmarks(track, coast)) {
    const hit = locate(track, spot.x, spot.z, null);
    assert.equal(sectionOf(sampleAt(track, hit.index)), 'coast');
    if (spot.model === 'beacon-reef') {
      assert.ok(-hit.lateral - spot.width / 2 > track.wallOffset + COAST.waterline);
      assert.ok(spot.y < COAST.seaLevel);
    } else if (spot.model === 'mountain-road') {
      const file = readFileSync(new URL('../../../public/models/scenery/mountain-road.glb', import.meta.url));
      const document: RidgeFile = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
      const heights: number[] = [];
      for (const { primitives } of document.meshes) {
        for (const { attributes } of primitives) {
          const bounds = document.accessors[attributes.POSITION];
          assert.ok(bounds);
          for (const x of [bounds.min[0], bounds.max[0]]) {
            for (const z of [bounds.min[2], bounds.max[2]]) {
              const corner = new Vector3(x, 0, z).multiplyScalar(spot.width).applyAxisAngle(new Vector3(0, 1, 0), spot.yaw);
              const edge = locate(track, spot.x + corner.x, spot.z + corner.z, null);
              assert.ok(edge.lateral > track.wallOffset);
              heights.push(hillHeight(edge.lateral - track.wallOffset));
            }
          }
        }
      }
      assert.ok(Math.abs(spot.y - Math.min(...heights)) < 0.001);
    } else {
      assert.ok(Math.abs(hillHeight(hit.lateral - track.wallOffset) - spot.y) < 0.25);
    }
  }
});
