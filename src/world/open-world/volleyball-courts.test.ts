import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt, shoreAt } from '../../../sim/world/world.ts';
import { sandSurfaceHeight } from './kelp-wrack.ts';
import { courtLineGeometry, courtLinesMatrix, courtMatrix, courtShadowMatrix, planVolleyballCourts, VOLLEYBALL_COURTS, type VolleyballCourt } from './volleyball-courts.ts';

const world = buildWorld(MALIBU);
const courts = planVolleyballCourts(world);

test('courts gather in small clusters on the dry sand, clear of roads', () => {
  assert.ok(courts.length >= 4);
  for (const court of courts) {
    const fromShore = shoreAt(world.map, court.x) - court.z;
    assert.ok(fromShore >= VOLLEYBALL_COURTS.swash + VOLLEYBALL_COURTS.lines.width / 2);
    assert.ok(court.z - sandStartAt(world, court.x) > VOLLEYBALL_COURTS.verge);
    assert.equal(onAnyRoad(world.index, court.x, court.z, VOLLEYBALL_COURTS.roadMargin), null);
    assert.ok(Math.abs(court.y + VOLLEYBALL_COURTS.sink - sandSurfaceHeight(world, court.x, court.z)) < 1e-9);
  }
  const neighbours = courts.filter((court) => courts.some((other) => other !== court && Math.abs(other.x - court.x) < VOLLEYBALL_COURTS.courtGap[1] + 1e-6));
  assert.ok(neighbours.length >= courts.length / 2);
});

test('each net spans down the beach, square to the shoreline', () => {
  for (const court of courts) {
    const span = new THREE.Vector3(1, 0, 0).transformDirection(courtMatrix(court));
    assert.ok(Math.abs(span.z) > Math.cos(VOLLEYBALL_COURTS.yawJitter) - court.slopeX ** 2 - court.slopeZ ** 2);
  }
});

test('the taped boundary stays inside an eight by sixteen metre court, with worn gaps', () => {
  const { length, width, band } = VOLLEYBALL_COURTS.lines;
  const geometry = courtLineGeometry(7);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  assert.ok(box);
  assert.ok(box.max.x <= width / 2 + band && box.min.x >= -width / 2 - band);
  assert.ok(box.max.z <= length / 2 + band && box.min.z >= -length / 2 - band);
  const full = (2 * (length + width)) * 4;
  assert.ok(geometry.getAttribute('position').count < full);
});

test('the baked net and its shadow ship with the game', () => {
  assert.ok(existsSync(`public/${VOLLEYBALL_COURTS.url}`));
  assert.ok(existsSync(`public/${VOLLEYBALL_COURTS.shadowUrl}`));
});

const turned: VolleyballCourt = { x: 12, y: 0.4, z: -30, yaw: 0.7, slopeX: 0.04, slopeZ: -0.03 };

test('the baked shadow lies along the net, unstretched, on a turned court', () => {
  const png = readFileSync(`public/${VOLLEYBALL_COURTS.shadowUrl}`);
  const [across, along] = VOLLEYBALL_COURTS.shadowSize;
  assert.ok(Math.abs(across / along - png.readUInt32BE(16) / png.readUInt32BE(20)) < 1e-9);
  const glb = readFileSync(`public/${VOLLEYBALL_COURTS.url}`);
  const gltf: { accessors: { type: string; min?: number[]; max?: number[] }[] } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  const reach = (axis: number): number => Math.max(...gltf.accessors.filter((a) => a.type === 'VEC3' && a.max && a.min).map((a) => (a.max?.[axis] ?? 0) - (a.min?.[axis] ?? 0)));
  assert.ok(reach(0) > reach(2) * 10);
  const shadow = courtShadowMatrix(turned);
  const net = new THREE.Vector3(1, 0, 0).transformDirection(courtMatrix(turned));
  const length = new THREE.Vector3(0, 0, 1).transformDirection(courtMatrix(turned));
  const long = new THREE.Vector3(1, 0, 0).applyMatrix4(shadow).sub(new THREE.Vector3().applyMatrix4(shadow));
  const short = new THREE.Vector3(0, 0, 1).applyMatrix4(shadow).sub(new THREE.Vector3().applyMatrix4(shadow));
  assert.ok(Math.abs(long.length() - across) < 1e-9 && Math.abs(short.length() - along) < 1e-9);
  assert.ok(long.clone().normalize().dot(net) > 1 - 1e-9);
  assert.ok(Math.abs(long.clone().normalize().dot(length)) < 1e-9);
});

test('the boundary tape draws over the net shadow', () => {
  const up = new THREE.Vector3(0, 1, 0).transformDirection(courtMatrix(turned));
  const height = (matrix: THREE.Matrix4): number => new THREE.Vector3().setFromMatrixPosition(matrix).sub(new THREE.Vector3(turned.x, turned.y, turned.z)).dot(up);
  assert.ok(height(courtShadowMatrix(turned)) > 0);
  assert.ok(height(courtShadowMatrix(turned)) < height(courtLinesMatrix(turned)));
  assert.ok(VOLLEYBALL_COURTS.shadowOffset < 0);
  assert.ok(VOLLEYBALL_COURTS.shadowOffset > VOLLEYBALL_COURTS.lines.offset);
});
