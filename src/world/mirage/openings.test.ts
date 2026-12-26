import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack, sampleAt, type Track } from '../../../sim/track.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { mirageAssets } from './assets.ts';
import { clearPlants } from './clearings.ts';
import { PLANT_ROW } from './dress.ts';
import { HEAVE, lateBy, settledAt } from './heave.ts';
import { buildFork } from './fork.ts';
import type { LandmarkSite, LandmarkView } from './landmarks.ts';
import { buildNight, NIGHT, railLateral } from './night.ts';
import { inBarrierGap, mayOpen, OPENINGS, openWay, stands } from './openings.ts';
import { extrude } from './place.ts';
import { buildSlipway } from './slipway.ts';
import { besideMain, floorAt, nearestOn, railOn, slipRow, slipTo, waysOf } from './way-deck.ts';

const seen = (station: number, split = 0): LandmarkView => ({ station, route: { split } }) as unknown as LandmarkView;

test('nothing of the old barrier is left in the way out to the sea', () => {
  const track = buildTrack(MIRAGE_COAST), { sky } = waysOf(track);
  assert.equal(OPENINGS.tiles.from, NIGHT.from);
  assert.equal(OPENINGS.tiles.metres, NIGHT.barrierMetres);
  for (let station: number = NIGHT.from; station < 1366; station += NIGHT.barrierMetres) {
    if (inBarrierGap(station + NIGHT.barrierMetres / 2, 1)) continue;
    for (const at of [station, station + NIGHT.barrierMetres]) for (const out of [-0.3, 0.3]) {
      const lateral = railLateral(track, at, 1) + out;
      for (let along = SKY.parts - 40; along < SKY.climbs + 20; along += 0.5) {
        const right = besideMain(track, along, -railOn(track, along, -1)), left = besideMain(track, along, railOn(track, along, 1));
        if (Math.abs(sky.toMain(along) - at) > 0.3) continue;
        assert.ok(lateral > left.lateral - 0.05 || lateral < right.lateral + 0.02, `${at}: ${lateral} between ${right.lateral} and ${left.lateral}`);
      }
    }
  }
});

test('an opening takes the wall away before the car and brings it back whole', () => {
  const track = buildTrack(MIRAGE_COAST), root = new THREE.Group(), from = 2100, to = 2300;
  const wall = mayOpen(track, new THREE.Mesh(extrude(track, from, to, 2, [{ lateral: -12.4, y: 0 }, { lateral: -12.4, y: 1 }])), 'coast'), posts = mayOpen(track, new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2), 'coast');
  const before = extrude(track, 2112, 2113, 1, [{ lateral: -12.5, y: 0 }]).getAttribute('position'), inside = extrude(track, 2200, 2201, 1, [{ lateral: -12.5, y: 0 }]).getAttribute('position');
  posts.setMatrixAt(0, new THREE.Matrix4().makeTranslation(before.getX(0), 0, before.getZ(0)));
  posts.setMatrixAt(1, new THREE.Matrix4().makeTranslation(inside.getX(0), 0, inside.getZ(0)));
  root.add(wall, posts);
  const whole = wall.geometry.getIndex()?.count ?? 0, opening = openWay(track, 'coast'), at = new THREE.Matrix4();
  opening.update(seen(1500));
  assert.equal(wall.geometry.getIndex()?.count, whole);
  opening.update(seen(2110));
  const kept = wall.geometry.getIndex()?.count ?? 0, pieces = root.children.filter((child) => child !== wall && child !== posts);
  assert.ok(kept < whole && kept > whole / 8, `${kept} of ${whole}`);
  assert.ok(pieces.length > 8 && pieces.every(({ visible }) => !visible));
  posts.getMatrixAt(0, at);
  assert.equal(at.elements[13], 0);
  posts.getMatrixAt(1, at);
  assert.ok((at.elements[13] ?? 0) < -8);
  opening.update(seen(1500));
  assert.equal(wall.geometry.getIndex()?.count, whole);
  posts.getMatrixAt(1, at);
  assert.equal(at.elements[13], 0);
});

test('the old barrier stands for the light plan and sinks only once the fork is armed', () => {
  const track = buildTrack(MIRAGE_COAST), middle = 1290, wave = HEAVE.waves.opens;
  assert.equal(stands(track, middle, 1), 1);
  const fork = openWay(track, 'fork');
  fork.update(seen(1560));
  assert.equal(stands(track, middle, 1), 0);
  assert.equal(stands(track, middle, -1), 1);
  assert.equal(stands(track, 1330, 1), 1);
  fork.update(seen(wave.trigger - 1));
  assert.equal(stands(track, middle, 1), 1);
  fork.update(seen(wave.trigger - 100, 170));
  assert.ok(stands(track, wave.from, 1) < 1);
  assert.equal(lateBy(wave, wave.from - 3), 3);
});

const ROOM = { side: 0.12, low: 0.06, high: 3, step: 0.6, reach: 60 } as const, STAND_IN = 'leaves';

function leftStanding(root: THREE.Object3D, track: Track, from: number, to: number, leftOf = (along: number): number => railOn(track, along, 1)): string[] {
  const { track: sky } = waysOf(track).sky, found = new Map<string, string>(), world = new THREE.Matrix4(), one = new THREE.Matrix4(), corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const, spot = new THREE.Vector3(), around = new THREE.Sphere();
  const middle = sampleAt(sky, Math.round((from + to) / 2 / sky.spacing)), centre = new THREE.Vector3(middle.x, 0, middle.z), wide = (to - from) / 2 + 20;
  const shown = (object: THREE.Object3D | null): boolean => object === null || (object.visible && shown(object.parent));
  const check = (name: string): void => {
    const { progress, lateral } = nearestOn(sky, spot.x, spot.z, from - 10, to + 10);
    if (progress < from || progress > to || lateral > leftOf(progress) - ROOM.side || lateral < ROOM.side - railOn(track, progress, -1)) return;
    const up = spot.y - floorAt(sky, progress, lateral);
    if (up > ROOM.low && up < ROOM.high) found.set(`${name} ${Math.round(progress / 10) * 10}`, `${name} at ${progress.toFixed(1)} ${lateral.toFixed(1)}, ${up.toFixed(2)} high`);
  };
  root.updateMatrixWorld(true);
  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh) || mesh.name === STAND_IN || !shown(mesh)) return;
    const geometry: THREE.BufferGeometry = mesh.geometry, position = geometry.getAttribute('position'), index = geometry.getIndex(), count = index ? index.count : position.count, name = mesh.name || (mesh.material instanceof THREE.MeshStandardMaterial ? mesh.material.customProgramCacheKey().slice(0, 30) : 'plain');
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    for (let copy = 0; copy < (mesh instanceof THREE.InstancedMesh ? mesh.count : 1); copy++) {
      world.copy(mesh.matrixWorld);
      if (mesh instanceof THREE.InstancedMesh) {
        mesh.getMatrixAt(copy, one);
        world.multiply(one);
      }
      if (geometry.boundingSphere) around.copy(geometry.boundingSphere).applyMatrix4(world);
      if (Math.hypot(around.center.x - centre.x, around.center.z - centre.z) > wide + around.radius) continue;
      for (let i = 0; i < count; i += 3) {
        corners.forEach((corner, k) => corner.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(world));
        const [a, b, c] = corners, long = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        if (Math.min(...corners.map(({ x, z }) => Math.hypot(x - centre.x, z - centre.z))) > wide || long > ROOM.reach) continue;
        const steps = Math.max(1, Math.ceil(long / ROOM.step));
        for (let u = 0; u <= steps; u++) for (let v = 0; u + v <= steps; v++) {
          spot.set(0, 0, 0).addScaledVector(a, u / steps).addScaledVector(b, v / steps).addScaledVector(c, 1 - (u + v) / steps);
          check(name);
        }
      }
    }
  });
  return [...found.values()];
}

test('once open, nothing of the old street stands in the way out to the sea, and the lane beside it keeps its asphalt', () => {
  const track = buildTrack(MIRAGE_COAST), { shared } = BAKE_WORLD, night = buildNight(track, shared), fork = buildFork({ track, shared, stage: {} } as unknown as LandmarkSite), whole = new THREE.Group().add(night.group), before = HEAVE.waves.opens.trigger - 1, after = settledAt(HEAVE.waves.opens, OPENINGS.quay.until + 3);
  for (const station of [before, after]) {
    fork.update(seen(station));
    night.update(station, true);
    if (station === before) assert.ok(leftStanding(whole, track, SKY.parts + 6, SKY.climbs).length > 3);
  }
  assert.deepEqual(leftStanding(whole, track, SKY.parts - 10, SKY.climbs), []);
  let opened = 0;
  night.group.traverse(({ name, visible }) => { if (name.endsWith('-opened')) opened += visible ? 100 : 1; });
  assert.ok(opened > 4 && opened < 100, `${opened}`);
});

test('once open, nothing of the coast road stands in the way up from the sea', () => {
  const { root, track, shared } = BAKE_WORLD, ontoRoad = (along: number): number => Math.min(railOn(track, along, 1), slipRow(track, along).left + 1.5), slipway = buildSlipway({ track, shared, stage: {} } as unknown as LandmarkSite), asleep: THREE.Object3D[] = [];
  root.traverse((group) => { if (group instanceof THREE.Group && !group.visible) asleep.push(group); });
  for (const group of asleep) group.visible = true;
  slipway.update(seen(1700));
  assert.ok(leftStanding(root, track, SKY.closes + 6, SKY.merges - 4, ontoRoad).length > 20);
  slipway.update(seen(2080));
  assert.deepEqual(leftStanding(root, track, SKY.wheels, SKY.merges - 4, ontoRoad), []);
  slipway.update(seen(1700));
  for (const group of asleep) group.visible = false;
});

test('no plant grows through the deck that comes up from the sea', () => {
  const { track } = BAKE_WORLD, { dress } = mirageAssets(), { track: sky } = waysOf(track).sky, wide = Object.keys(PLANT_ROW).length;
  const last = slipTo(track), onDeck = (plants: Float32Array): number => {
    let found = 0;
    for (let at = 0; at < plants.length; at += wide) {
      const { progress, lateral } = nearestOn(sky, plants[at + PLANT_ROW.x] ?? 0, plants[at + PLANT_ROW.z] ?? 0, SKY.wheels, last);
      if (progress > SKY.wheels && progress < last && lateral > -railOn(track, progress, -1) && lateral < Math.min(railOn(track, progress, 1), slipRow(track, progress).left)) found++;
    }
    return found;
  };
  assert.ok(onDeck(dress.plants) > 200);
  assert.equal(onDeck(clearPlants(track, dress).plants), 0);
});
