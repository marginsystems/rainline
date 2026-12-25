import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { REFLECTED_LAYER } from '../../render/reflection.ts';
import { balloonPose, balloonShape, BALLOONS, buildBalloons } from './balloons.ts';
import { createMirageUniforms } from './finish.ts';
import { planFlight } from './helicopter-flight.ts';
import type { LandmarkSite, LandmarkView } from './landmarks.ts';

const track = buildTrack(MIRAGE_COAST);

test('the balloon has curved fabric panels, outward normals and a basket below the open mouth', () => {
  const shape = balloonShape(), { folds, rings, gores } = BALLOONS;
  const normal = shape.getAttribute('normal'), points = shape.getAttribute('position'), stride = folds * gores + 1;
  shape.computeBoundingBox();
  assert.equal(shape.boundingBox?.min.y, -15);
  assert.ok((shape.boundingBox?.max.y ?? 0) > 14);
  for (let i = 0; i < points.count; i++) {
    assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, i).length() - 1) < 0.001);
  }
  for (let row = 1; row < rings; row++) {
    const i = row * stride;
    assert.ok(normal.getZ(i) > 0);
    assert.ok(Math.abs(points.getZ(i) - points.getZ(i + stride - 1)) < 0.001);
  }
});

test('the whole drift envelope stays clear of other balloons, the helicopter and the road', () => {
  const route = planFlight(track);
  const path = Array.from({ length: Math.ceil(track.length / 4) }, (_, i) => {
    const point = route.at(i * 4);
    return new THREE.Vector3(point.x.value, point.y.value, point.z.value);
  });
  for (const [index, entry] of BALLOONS.fleet.entries()) {
    const centre = new THREE.Vector3(...entry.centre), margin = 16 * entry.scale + Math.hypot(...BALLOONS.drift);
    const here = locate(track, centre.x, centre.z, null);
    assert.ok(Math.abs(here.lateral) > track.wallOffset + margin);
    assert.ok(centre.y > margin);
    assert.ok(path.every((p) => centre.distanceTo(p) > margin + 10));
    for (const other of BALLOONS.fleet.slice(index + 1)) assert.ok(centre.distanceTo(new THREE.Vector3(...other.centre)) > margin * 2);
  }
});

test('daylight drift draws once in both views and resets after a change of station', () => {
  const site = { track, shared: createMirageUniforms() } as LandmarkSite;
  const landmark = buildBalloons(site), mesh = landmark.group.children[0];
  assert.ok(mesh instanceof THREE.InstancedMesh);
  assert.equal(mesh.count, BALLOONS.fleet.length);
  assert.ok(mesh.layers.isEnabled(REFLECTED_LAYER));
  const pose = new THREE.Object3D();
  balloonPose(0, 0, pose);
  const at = (station: number, night = 0) => {
    landmark.update({ dt: 0.1, night, lap: 1, station } as LandmarkView);
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(0, matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix);
  };
  const first = at(0);
  assert.ok(first.distanceTo(pose.position) < 0.001);
  assert.ok(first.distanceTo(at(3)) > 0.01);
  at(1300, 1);
  assert.equal(landmark.group.visible, false);
  assert.ok(first.equals(at(0)));
  assert.equal(landmark.group.visible, true);
});
