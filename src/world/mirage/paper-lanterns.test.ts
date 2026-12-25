import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createMirageUniforms } from './finish.ts';
import { coarseLocator } from './ground-plan.ts';
import { NIGHT } from './night.ts';
import { buildPaperLanterns, lanternSockets, PAPER } from './paper-lanterns.ts';
import { planBulbs } from './street-bulbs.ts';
import { STREET_TREES, treeStations } from './street-trees.ts';

const track = buildTrack(MIRAGE_COAST), anchors = lanternSockets(track, NIGHT.gantries);

test('lanterns use existing street bulbs and avoid the trees and overhead sign frames', () => {
  const bulbs = new Set(planBulbs(track).map((point) => point.join(' '))), locate = coarseLocator(track);
  assert.ok(anchors.length > 40 && anchors.length < 90);
  for (const [i, point] of anchors.entries()) {
    const [x, y, z] = point, { station, lateral } = locate(x, z);
    assert.ok(bulbs.has(point.join(' ')));
    assert.ok(lateral > 14 && lateral < 19 && y > 5);
    assert.ok(treeStations().every((s) => Math.hypot(s - station, lateral - STREET_TREES.pavement.lateral) >= PAPER.tree));
    assert.ok(NIGHT.gantries.every((s) => Math.abs(s - station) >= PAPER.frame));
    assert.ok(anchors.slice(0, i).every(([a, , b]) => Math.hypot(x - a, z - b) > PAPER.spacing));
  }
});

test('one instanced shade batch swings around fixed sockets and keeps the tassels off the street', () => {
  const shared = createMirageUniforms(), { mesh, update } = buildPaperLanterns(track, shared, NIGHT.gantries);
  assert.equal(mesh.count, anchors.length);
  const matrix = new THREE.Matrix4(), point = new THREE.Vector3(), initial = mesh.instanceMatrix.array.slice();
  shared.uTime.value = 1.5;
  update();
  for (const [i, socket] of anchors.entries()) {
    mesh.getMatrixAt(i, matrix);
    assert.ok(point.setFromMatrixPosition(matrix).distanceTo(new THREE.Vector3(...socket)) < 0.0001);
    assert.ok(Math.abs(matrix.determinant() - 1) < 0.00001);
    assert.ok(point.set(0, PAPER.profile[0][1], 0).applyMatrix4(matrix).y > 4.5);
  }
  assert.notDeepEqual(initial, mesh.instanceMatrix.array);
  shared.uTime.value = 0;
  update();
  assert.deepEqual(initial, mesh.instanceMatrix.array);
});
