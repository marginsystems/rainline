import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { courseHeight, MIRAGE_COAST, roadLift, WIDTH } from '../../../sim/mirage/course.ts';
import { worldAt } from '../../../sim/mirage/world.ts';
import { buildTrack, frameAlong, locate } from '../../../sim/track.ts';
import { CHASE } from '../../camera/chase-camera.ts';
import { pixelsAcross } from '../../render/pixel-footprint.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { createMirageUniforms } from './finish.ts';
import type { LandmarkSite, LandmarkView } from './landmarks.ts';
import { buildLeafDrift, LEAF_DRIFT } from './leaf-drift.ts';

const track = buildTrack(MIRAGE_COAST);

function fixture() {
  const camera = new THREE.PerspectiveCamera(CHASE.fov, 16 / 9, 0.1, 1000), shared = createMirageUniforms();
  const drift = buildLeafDrift({ track, shared, stage: { camera } } as LandmarkSite);
  const leaves = drift.group.children[0];
  assert.ok(leaves instanceof THREE.InstancedMesh);
  const update = (station: number, dt = 0, speed = 0): void => {
    const at = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
    camera.position.set(at.x - at.tx * CHASE.distance, roadLift(station) + CHASE.height, at.z - at.tz * CHASE.distance);
    camera.lookAt(at.x + at.tx * CHASE.lookAhead, roadLift(station) + CHASE.lookHeight, at.z + at.tz * CHASE.lookAhead);
    camera.updateMatrixWorld();
    drift.update({ ...worldAt(station), station, dt, lap: 1, speed, eye: camera.position } as LandmarkView);
  };
  const pose = (i: number) => {
    const matrix = new THREE.Matrix4();
    leaves.getMatrixAt(i, matrix);
    return matrix;
  };
  return { drift, leaves, camera, update, pose, shared };
}

test('one folded, shadow-receiving leaf batch stays out of the mirror and ambient occlusion', () => {
  const { drift, leaves } = fixture();
  assert.equal(drift.group.children.length, 1);
  assert.ok(drift.overlays?.includes(leaves));
  assert.ok(leaves.layers.isEnabled(UNREFLECTED_LAYER));
  assert.equal(leaves.material.forceSinglePass, true);
  assert.equal(leaves.receiveShadow, true);
  const normals = leaves.geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) {
    const normal = new THREE.Vector3().fromBufferAttribute(normals, i);
    assert.ok(Math.abs(normal.length() - 1) < 0.001);
    assert.ok(normal.y > 0);
  }
  assert.ok(normals.getZ(3) * normals.getZ(7) < 0);
});

test('the chase view catches loose gusts on both verges and leaves fade before becoming subpixel', () => {
  for (const station of [72, 210, 952, 2380]) {
    const { update, leaves, pose, camera, shared } = fixture();
    update(station);
    let inView = 0;
    for (let i = 0; i < leaves.count; i++) {
      const matrix = pose(i), point = new THREE.Vector3().setFromMatrixPosition(matrix);
      const width = matrix.getMaxScaleOnAxis() * LEAF_DRIFT.width;
      assert.ok(pixelsAcross(width, point.distanceTo(camera.position), camera.fov, shared.uTall.value) >= 1);
      point.project(camera);
      if (Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && point.z < 1 && leaves.geometry.getAttribute('aLeafFade').getX(i) > 0.25) {
        assert.equal(Math.sign(point.x), station === 952 ? -1 : 1);
        inView++;
      }
    }
    assert.ok(inView > 0, String(station));
    shared.uTall.value = 32;
    update(station);
    assert.equal(leaves.count, 0);
  }
});

test('flutter and the passing wake leave the driving surface clear over a lap at speed', () => {
  const { leaves, update, pose } = fixture();
  const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  let seen = 0;
  for (let station = 0; station < track.length; station += 4) {
    update(station, 0.08, 50);
    frameAlong(track, station, frame);
    if (station > 400 && station < 625 || station > 1350 && station < 1800) assert.equal(leaves.count, 0);
    for (let i = 0; i < leaves.count; i++) {
      const matrix = pose(i), point = new THREE.Vector3().setFromMatrixPosition(matrix);
      const along = (point.x - frame.x) * frame.tx + (point.z - frame.z) * frame.tz;
      const { lateral, progress } = locate(track, point.x, point.z, Math.round((station + along) / track.spacing));
      assert.ok(Math.abs(lateral) - matrix.getMaxScaleOnAxis() > WIDTH.road);
      assert.ok(point.y > courseHeight(progress, lateral, 0));
      seen++;
    }
  }
  assert.ok(seen > 100);
});

test('falling leaves rotate, pause with the clock, and restart after a jump out of the tunnel', () => {
  const { update, pose, leaves, drift } = fixture();
  update(72);
  const first = pose(0);
  update(72);
  assert.ok(first.equals(pose(0)));
  update(72, 0.05);
  const now = pose(0);
  assert.notEqual(first.elements[0], now.elements[0]);
  assert.ok(new THREE.Vector3().setFromMatrixPosition(first).distanceTo(new THREE.Vector3().setFromMatrixPosition(now)) < 0.3);
  update(510, 0.05);
  assert.equal(leaves.count, 0);
  assert.equal(drift.group.visible, false);
  update(72, 0.05);
  assert.ok(first.equals(pose(0)));
});
