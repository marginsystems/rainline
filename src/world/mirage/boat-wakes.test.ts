import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { ANCHORED, KINDS, planFleet } from './anchorages.ts';
import { boatPose, buildWakes, courseAt, COURSES, WAKE, WAKE_SHADERS, wakeGeometry } from './boat-wakes.ts';
import { coarseLocator } from './ground-plan.ts';
import type { LandNote } from './land.ts';
import { openPack } from './pack.ts';
import { planMarks } from './sea-marks.ts';
import { lineAway, seaLine } from './sea-line.ts';
import { depthAt } from './water.ts';

await MeshoptDecoder.ready;

const track = buildTrack(MIRAGE_COAST), shore = new Uint8Array(openPack<LandNote>(new Uint8Array(readFileSync('public/mirage/coast/land.bin')).buffer, MeshoptDecoder).part('shore'));
const ROOM = { way: 36, boats: 7, marks: 8, deep: 4, moments: 160 } as const;

test('a boat under way never crosses the way of the player, a boat at anchor, a buoy or the shallows', () => {
  const line = seaLine(track), fleet = planFleet(track, shore), marks = planMarks(track), locate = coarseLocator(track);
  for (const course of COURSES) for (let i = 0; i < ROOM.moments; i++) {
    const { x, z } = courseAt(course, course.period * i / ROOM.moments), long = 7 * course.size;
    assert.ok(lineAway(line, x, z, 1400, SKY.closes) > ROOM.way, `${course.kind} ${x.toFixed(0)} ${z.toFixed(0)} in the way`);
    assert.ok(Math.abs(locate(x, z).lateral) > ANCHORED.road + long && depthAt(shore, x, z) > ROOM.deep, `${course.kind} ${x.toFixed(0)} ${z.toFixed(0)} aground`);
    for (const boat of fleet) assert.ok(Math.hypot(boat.x - x, boat.z - z) > ROOM.boats + KINDS[boat.kind].stern * boat.size, `${course.kind} rams a boat at ${x.toFixed(0)} ${z.toFixed(0)}`);
    for (const mark of marks) assert.ok(Math.hypot(mark.x - x, mark.z - z) > ROOM.marks);
  }
});

test('a boat under way looks where it goes, at the pace of a real one', () => {
  const pose = new THREE.Matrix4(), ahead = new THREE.Vector3(), step = 0.01;
  for (const course of COURSES) for (let i = 0; i < 40; i++) {
    const seconds = course.period * i / 40, now = courseAt(course, seconds), next = courseAt(course, seconds + step), way = [(next.x - now.x) / step, (next.z - now.z) / step] as const;
    assert.ok(Math.abs(Math.hypot(...way) - now.speed) < 0.05);
    assert.ok(Math.abs(Math.sin(now.yaw) * now.speed - way[0]) < 0.05 && Math.abs(Math.cos(now.yaw) * now.speed - way[1]) < 0.05);
    assert.ok(now.speed > (course.kind === 'yacht' ? 1.2 : 3.5) && now.speed < (course.kind === 'yacht' ? 6 : 15), `${course.kind} ${now.speed}`);
    boatPose(course, seconds, pose);
    ahead.set(0, 0, 1).transformDirection(pose);
    assert.ok(ahead.x * way[0] + ahead.z * way[1] > now.speed * 0.98);
    assert.ok(Math.abs(new THREE.Vector3().setFromMatrixPosition(pose).y - SEA_LEVEL) < 1e-9);
  }
});

test('all wakes are one draw that stays out of the mirror and fades with the night', () => {
  let loads = 0;
  const wakes = buildWakes({ uTime: { value: 3 } }, { foam: new THREE.Texture(), load: async () => { loads++; } }), { mesh } = wakes;
  wakes.update(0.25);
  assert.equal(loads, 1);
  assert.equal(mesh.layers.mask, 1 << UNREFLECTED_LAYER);
  assert.ok(mesh.material instanceof THREE.ShaderMaterial && mesh.material.uniforms['uDaylight']?.value === 0.75 && mesh.material.uniforms['uTime']?.value === 3);
  const geometry = wakeGeometry(COURSES), sphere = mesh.geometry.boundingSphere;
  assert.equal(geometry.instanceCount, COURSES.length);
  assert.equal((geometry.getIndex()?.count ?? 0) / 3, WAKE.steps * 2);
  for (const name of ['_loop', '_pace', '_arms', '_core']) assert.ok(geometry.getAttribute(name).count === COURSES.length, name);
  assert.ok(sphere);
  for (const course of COURSES) {
    const around = wakes.around(course);
    assert.ok(sphere.center.distanceTo(around.center) + around.radius <= sphere.radius + 1e-6);
    for (let seconds = 0; seconds < course.period; seconds += 2) {
      const { x, z } = courseAt(course, seconds);
      assert.ok(around.containsPoint(new THREE.Vector3(x, SEA_LEVEL, z)));
    }
  }
});

test('the shader of the wake holds plain numbers only', () => {
  for (const text of WAKE_SHADERS) {
    assert.doesNotMatch(text, /undefined|NaN|Infinity|\[object/);
    assert.ok([...text.matchAll(/pow\(/g)].every(({ index }) => text.slice(index).startsWith('pow(max(')));
  }
});
