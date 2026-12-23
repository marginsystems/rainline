import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { BOARD_SHEET } from './festa-art.ts';
import { LAUNCH_DAY } from './festa-plan.ts';
import { bannerPole, beamBetween, facingBack, mast, RIG, rod, ropeAlong, standing, timberBox } from './festa-rig.ts';
import { Solid } from './solid.ts';

const track = buildTrack(MIRAGE_COAST), spot = (place: THREE.Matrix4): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(place);
const lowest = (pieces: readonly THREE.BufferGeometry[]): number => Math.min(...pieces.map((piece) => {
  piece.computeBoundingBox();
  return piece.boundingBox?.min.y ?? 0;
}));

test('things stand upright beside the road with their right hand to the bay', () => {
  const place = standing(track, 40, 13, 0.5), at = spot(place), road = frameAlong(track, 40, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), right = new THREE.Vector3(1, 0, 0).transformDirection(place), back = new THREE.Vector3(0, 0, 1).transformDirection(place);
  assert.ok(Math.abs((at.x - road.x) * road.nx + (at.z - road.z) * road.nz - 13) < 1e-6 && Math.abs(at.y - roadLift(40) - 0.5) < 1e-6);
  assert.ok(right.x * road.nx + right.z * road.nz < -0.999 && back.x * road.tx + back.z * road.tz < -0.999);
  assert.ok(Math.abs(place.determinant() - 1) < 1e-6);
});

test('the hoarding turns its face to the road it was aimed at', () => {
  const { station, lateral, low, faces } = LAUNCH_DAY.board, panel = facingBack(track, station, lateral, low, faces), front = new THREE.Vector3(0, 0, 1).transformDirection(panel), aim = spot(standing(track, faces)).sub(spot(panel)).setY(0).normalize();
  assert.ok(front.distanceTo(aim) < 1e-6 && Math.abs(panel.determinant() - 1) < 1e-6);
});

test('poles and masts are sunk into the ground', () => {
  assert.ok(lowest(bannerPole(1)) < -2 && lowest(mast(8)) < -2);
  assert.ok(Math.abs(lowest(bannerPole(1)) - lowest(bannerPole(-1))) < 1e-6);
});

test('a rod, a beam and a rope reach from end to end', () => {
  const pipe = rod([1, 0, 0], [1, 3, 4], [0.05, 0.05], RIG.iron), solid = new Solid(), rope = ropeAlong((share) => [share * 10, 0, 0], new THREE.Matrix4(), 5);
  pipe.computeBoundingBox();
  assert.ok(pipe.boundingBox && Math.abs(pipe.boundingBox.max.y - 3) < 0.06 && Math.abs(pipe.boundingBox.max.z - 4) < 0.06 && Math.abs(pipe.boundingBox.min.y) < 0.06);
  beamBetween(solid, [0, 0, 0], [0, 4, 3], 0.2, 1, 1);
  const heights = solid.positions.filter((_, i) => i % 3 === 1);
  assert.equal(solid.count, 36);
  assert.ok(Math.abs(Math.max(...heights) - 4) < 0.1 && Math.abs(Math.min(...heights)) < 0.1);
  assert.equal(rope.length, 5);
  for (const piece of rope) assert.ok(Math.abs(new THREE.Vector3().setFromMatrixScale(piece).z - 2) < 1e-6);
});

test('bare timber takes its grain from the timber of the sheet', () => {
  const solid = new Solid(), [, top, , tall] = BOARD_SHEET.timber, [, height] = BOARD_SHEET.size;
  timberBox(solid, new THREE.Matrix4(), [5, 0.2, 0.1], { seed: 3, tone: 0.8 });
  for (let i = 0; i < solid.uvs.length; i += 2) {
    const across = solid.uvs[i] ?? -1, down = (1 - (solid.uvs[i + 1] ?? -1)) * height;
    assert.ok(across >= -1e-6 && across <= 1 + 1e-6 && down > top - 1e-3 && down < top + tall + 1e-3, `${across}, ${down}`);
  }
});
