import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, roadLift, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { seededRandom } from '../random.ts';
import { clothGeometry } from './festa-cloth.ts';
import { LAUNCH_DAY, planPoles, roadAt } from './festa-plan.ts';
import { RIG, standing } from './festa-rig.ts';
import { buildLaunchSigns, pastePosters, planBoard, planCloth, planRig, planRopes, SIGNS } from './festa-signs.ts';
import { VISITORS } from './festa-visitors.ts';
import { createMirageUniforms } from './finish.ts';
import { coarseLocator } from './ground-plan.ts';
import type { LandmarkSite } from './landmarks.ts';
import { Solid } from './solid.ts';

const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), LANES = 11.5, HEADROOM = 5.5;

function beside(x: number, y: number, z: number): { readonly station: number; readonly lateral: number; readonly up: number } {
  const { station } = locate(x, z), road = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return { station, lateral: (x - road.x) * road.nx + (z - road.z) * road.nz, up: y - roadLift(station) };
}

test('nothing of the festa hangs low over the lanes', () => {
  const pieces = [...planCloth(track, seededRandom(SIGNS.seed)).map(clothGeometry), ...planRig(track)];
  for (const piece of pieces) {
    const at = piece.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const { station, lateral, up } = beside(at.getX(i), at.getY(i), at.getZ(i));
      assert.ok(Math.abs(lateral) > LANES || up > HEADROOM, `${up.toFixed(1)} m up at ${station.toFixed(0)}, ${lateral.toFixed(1)}`);
      assert.ok(Math.abs(lateral) > WIDTH.wall || up > 3, `${up.toFixed(1)} m up at ${station.toFixed(0)}, ${lateral.toFixed(1)}`);
    }
  }
  for (const rope of planRopes(track)) assert.ok(beside(...new THREE.Vector3().setFromMatrixPosition(rope).toArray()).up > HEADROOM);
});

test('every banner hangs from the arm of its own pole', () => {
  const cloths = planCloth(track, seededRandom(SIGNS.seed)).map(({ place }) => new THREE.Vector3().setFromMatrixPosition(place)), { hill, bay } = LAUNCH_DAY.poles, { gap, size: [wide], top } = SIGNS.banner;
  for (const { station, side } of planPoles()) {
    const pole = new THREE.Vector3().setFromMatrixPosition(standing(track, station, side > 0 ? hill : bay, top));
    assert.ok(cloths.some((cloth) => Math.abs(cloth.distanceTo(pole) - gap - wide / 2) < 1e-6), String(station));
  }
  assert.ok(top < RIG.pole.arm[0] && gap + wide < RIG.pole.arm[1]);
});

test('each cloth over the road has a rope above and one below, each string of pennants has one', () => {
  assert.equal(planRopes(track).length, RIG.rope.pieces * (LAUNCH_DAY.overhead.length * 2 + LAUNCH_DAY.bunting.length));
});

test('the hoarding stands off the road on posts that reach below the hill', () => {
  const { station, low, sunk, size: [, tall] } = LAUNCH_DAY.board, { positions } = planBoard(track, seededRandom(1)), heights = positions.filter((_, i) => i % 3 === 1), road = roadAt(station);
  for (let i = 0; i < positions.length; i += 3) assert.ok(beside(positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0).lateral > WIDTH.wall + 2);
  assert.ok(Math.abs(Math.min(...heights) - (road + low - sunk)) < 0.2 && Math.max(...heights) < road + low + tall + 0.2);
});

test('the posters lie flat on the leaning wall', () => {
  const solid = new Solid(), { wall, pictures } = LAUNCH_DAY.posters;
  pastePosters(track, solid, seededRandom(1));
  assert.equal(solid.count, pictures.length * 6);
  for (let i = 0; i < solid.positions.length; i += 3) {
    const { lateral, up } = beside(solid.positions[i] ?? 0, solid.positions[i + 1] ?? 0, solid.positions[i + 2] ?? 0), before = wall.foot + wall.lean * (up - wall.y) - lateral;
    assert.ok(before > 0.002 && before < 0.04, `${before.toFixed(3)} m before the wall`);
  }
});

const pen: ProxyHandler<object> = { get: () => () => new Proxy({}, pen), set: () => true }, sheet = (): object => ({ getContext: () => new Proxy({}, pen), addEventListener: () => undefined, removeEventListener: () => undefined });

test('only ropes, cloth and the flat shadows under the cars stay out of the ambient occlusion', () => {
  Object.assign(globalThis, { document: { createElement: sheet, createElementNS: sheet } });
  const { group, overlays = [] } = buildLaunchSigns({ track, shared: createMirageUniforms(), stage: {} } as unknown as LandmarkSite), solid: string[] = [];
  group.traverse((object) => { if (object instanceof THREE.Mesh && !overlays.includes(object)) solid.push(object.name); });
  assert.deepEqual(solid.sort(), ['festa-board', 'festa-chairs', 'festa-layby', 'festa-rig']);
  assert.deepEqual(overlays.slice(0, 2).map(({ name }) => name), ['festa-rope', 'festa-cloth']);
  const shadows = overlays.slice(2);
  assert.equal(shadows.length, VISITORS.cars.length);
  for (const shadow of shadows) {
    assert.ok(shadow instanceof THREE.Mesh && shadow.material instanceof THREE.MeshStandardMaterial);
    assert.ok(shadow.material.transparent && !shadow.material.depthWrite && !shadow.castShadow);
  }
});
