import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { lampFrameGeometry, lampYaw, poolFootprint, STREET_LAMP } from './lamps.ts';

const TRIANGLE_BUDGET = 800;

test('lamp frame is a tapered pole bending into an arm with a cobra head', () => {
  const geometry = lampFrameGeometry();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  assert.ok(box);
  assert.ok(box.min.y < 0, 'pole sinks into the footing');
  assert.ok(box.max.y > STREET_LAMP.height && box.max.y < STREET_LAMP.height + STREET_LAMP.armRise + STREET_LAMP.armRadius * 2);
  const housingEnd = STREET_LAMP.armMetres - STREET_LAMP.housingSetback - STREET_LAMP.armRadius + (STREET_LAMP.housing.at(-1)?.[1] ?? 0);
  assert.ok(Math.abs(box.max.x - housingEnd) < 0.02, `arm reaches ${box.max.x}`);
  assert.ok(box.min.x > -STREET_LAMP.poleRadius[0] - 0.01);
  assert.ok(geometry.getAttribute('position').count / 3 <= TRIANGLE_BUDGET);
});

test('lens face shows just below the housing, centred on the arm reach', () => {
  const geometry = lampFrameGeometry();
  const positions = geometry.getAttribute('position');
  const [lensLength] = STREET_LAMP.headSize;
  let lowest = Infinity;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    if (Math.abs(x - STREET_LAMP.armMetres) < lensLength / 2) lowest = Math.min(lowest, positions.getY(i));
  }
  const lensBottom = STREET_LAMP.height - STREET_LAMP.lensDrop - STREET_LAMP.headSize[1] / 2;
  assert.ok(lowest - lensBottom > 0 && lowest - lensBottom < 0.02, `housing underside ${lowest} vs lens bottom ${lensBottom}`);
});

test('arm points across the road toward the lane it lights', () => {
  const along = new THREE.Vector3(1, 0, 0);
  for (const [nx, nz] of [[1, 0], [0, 1], [Math.SQRT1_2, -Math.SQRT1_2]] as const) {
    for (const inward of [-1, 1]) {
      const arm = along.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), lampYaw(nx, nz, inward));
      assert.ok(Math.abs(arm.x - inward * nx) < 1e-9 && Math.abs(arm.z - inward * nz) < 1e-9);
    }
  }
});

test('lamp light falls in a pool stretched along the road and thrown toward the lane', () => {
  for (const [tx, tz] of [[1, 0], [0, 1], [Math.SQRT1_2, -Math.SQRT1_2]] as const) {
    const sample = { x: 10, z: -4, nx: -tz, nz: tx, tx, tz };
    for (const inward of [-1, 1]) {
      const headAt = -inward * 4;
      const pool = poolFootprint(sample, headAt, inward);
      const lateral = (pool.x - sample.x) * sample.nx + (pool.z - sample.z) * sample.nz;
      assert.ok(Math.abs(lateral - (headAt + inward * STREET_LAMP.poolReach)) < 1e-9, 'pool sits past the lamp head, over the lane');
      const long = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), pool.yaw);
      assert.ok(Math.abs(long.x - tx) < 1e-9 && Math.abs(long.z - tz) < 1e-9, 'long axis follows the road');
      assert.ok(pool.along > pool.across);
    }
  }
});
