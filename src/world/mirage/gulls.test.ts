import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, roadLift, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong, locate } from '../../../sim/track.ts';
import { CHASE } from '../../camera/chase-camera.ts';
import { pixelsAcross } from '../../render/pixel-footprint.ts';
import { createMirageUniforms } from './finish.ts';
import { buildGulls, GULLS } from './gulls.ts';
import { planFlight } from './helicopter-flight.ts';
import type { LandmarkSite, LandmarkView } from './landmarks.ts';

const track = buildTrack(MIRAGE_COAST);
const start = frameAlong(track, 0, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
const eye = new THREE.Vector3(start.x - start.tx * CHASE.distance, roadLift(0) + CHASE.height, start.z - start.tz * CHASE.distance);

function fixture() {
  const landmark = buildGulls({ track, shared: createMirageUniforms() } as LandmarkSite);
  const flock = landmark.group.children[0];
  assert.ok(flock instanceof THREE.InstancedMesh);
  const update = (dt: number, night = 0, camera = eye): void => landmark.update({ dt, night, eye: camera, shelter: 0, station: 0, lap: 1 } as LandmarkView);
  const pose = (index: number): THREE.Matrix4 => {
    const matrix = new THREE.Matrix4();
    flock.getMatrixAt(index, matrix);
    return matrix;
  };
  return { group: landmark.group, flock, update, pose };
}

test('the flock carries its wing shapes from the start, so the warm-up can draw it before the first beat', () => {
  const { flock } = fixture();
  assert.ok(flock.morphTexture);
  assert.equal(flock.morphTexture.image.height, flock.count);
});

test('the opening shows seven gulls together in one batch with dark outer wings and a pale body', () => {
  const { group, flock, update, pose } = fixture();
  update(0);
  assert.equal(group.children.length, 1);
  assert.equal(flock.count, 7);
  assert.equal(flock.material.forceSinglePass, true);
  const shape: THREE.BufferGeometry = flock.geometry;
  const colour = shape.getAttribute('color');
  assert.ok(colour.getX(0) > 0.8 && colour.getX(colour.count - 1) < 0.1);
  const wings = shape.morphAttributes.position;
  assert.ok(wings && wings[0] && wings[1]);
  const tip = colour.count - 1;
  assert.ok(wings[0].getY(tip) - wings[1].getY(tip) > 1);
  assert.ok(pixelsAcross(1.58, GULLS.fade[1], CHASE.fov, 1080) > 10);
  const camera = new THREE.PerspectiveCamera(CHASE.fov, 16 / 9, 0.1, 1000);
  camera.position.copy(eye);
  camera.lookAt(start.x + start.tx * CHASE.lookAhead, roadLift(0) + CHASE.lookHeight, start.z + start.tz * CHASE.lookAhead);
  camera.updateMatrixWorld();
  for (let i = 0; i < flock.count; i++) {
    const point = new THREE.Vector3().setFromMatrixPosition(pose(i)).add(group.position).project(camera);
    assert.ok(point.x > 0 && point.x < 0.9 && point.y > 0 && point.y < 0.9 && point.z < 1);
  }
});

test('the flock banks over the sea clear of the helicopter, road and other birds for a full orbit', () => {
  const { group, flock, update, pose } = fixture(), plan = planFlight(track);
  const helicopter = Array.from({ length: 130 }, (_, i) => {
    const { x, y, z } = plan.at(i * 20);
    return new THREE.Vector3(x.value, y.value, z.value);
  });
  const previous: THREE.Vector3[] = [], step = 1 / 20;
  let flapping = false, gliding = false;
  for (let time = 0; time < Math.PI * 2 / GULLS.turn; time += step) {
    update(step);
    const now: THREE.Vector3[] = [];
    for (let i = 0; i < flock.count; i++) {
      const matrix = pose(i), local = new THREE.Vector3().setFromMatrixPosition(matrix), world = local.clone().add(group.position);
      assert.ok(locate(track, world.x, world.z, null).lateral < -WIDTH.wall - 10);
      assert.ok(helicopter.every((point) => world.distanceTo(point) > 10));
      assert.ok(now.every((other) => world.distanceTo(other) > 2));
      assert.ok(new THREE.Vector3().setFromMatrixColumn(matrix, 1).dot(local.setY(0)) < 0);
      const before = previous[i];
      if (before) assert.ok(world.clone().sub(before).normalize().dot(new THREE.Vector3().setFromMatrixColumn(matrix, 2)) > 0.999);
      now.push(world);
      previous[i] = world;
    }
    const influence = flock.morphTexture?.image.data?.[0];
    flapping ||= typeof influence === 'number' && influence < 0.2;
    gliding ||= influence === 1;
  }
  assert.ok(flapping && gliding);
});

test('the birds fade out with distance and leave the night sky clear', () => {
  const { group, flock, update } = fixture();
  update(0, 0, group.position.clone().addScalar(75));
  assert.ok(flock.material.opacity > 0 && flock.material.opacity < 1);
  update(0, 1);
  assert.equal(group.visible, false);
  update(0, 0, group.position.clone().addScalar(150));
  assert.equal(group.visible, false);
  update(0);
  assert.equal(group.visible, true);
});
