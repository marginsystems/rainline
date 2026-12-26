import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { REFLECTED_LAYER } from '../../render/reflection.ts';
import { buildFestaFireworks, FIREWORKS } from './festa-fireworks.ts';
import { coarseLocator, groundAt, LAND } from './ground-plan.ts';
import type { LandmarkSite, LandmarkView } from './landmarks.ts';

const track = buildTrack(MIRAGE_COAST);
const site = { track, stage: { drawnSize: () => ({ width: 1920, height: 1080 }) } } as LandmarkSite;
const view = (station: number, night = 1, lap = 1): LandmarkView => ({
  station, lap, dt: 1 / 60, night, dusk: 1, speed: 50, shelter: 0, yaw: 0, eye: new THREE.Vector3(), car: new THREE.Vector3(),
});

function display() {
  const landmark = buildFestaFireworks(site), cloud = landmark.group.children[0];
  assert.ok(cloud instanceof THREE.Points && cloud.material instanceof THREE.ShaderMaterial);
  const value = (key: string): number => Number(cloud.material.uniforms[key]?.value);
  return { ...landmark, cloud, value };
}

test('the festa draws a single reflected cloud with a fixed set of seeded trails and no ambient occlusion', () => {
  const { cloud, group, overlays } = display(), { stars, shells, streak, trail } = FIREWORKS;
  assert.equal(group.children.length, 1);
  assert.equal(overlays?.[0], cloud);
  assert.ok(cloud.layers.isEnabled(REFLECTED_LAYER));
  assert.equal(cloud.material.depthWrite, false);
  assert.equal(cloud.material.blending, THREE.AdditiveBlending);
  const other = display().cloud;
  for (const key of ['position', 'aPath', 'aTone', 'aTime']) {
    const attribute = cloud.geometry.getAttribute(key);
    assert.equal(attribute.count, shells.length * (stars * trail + streak));
    assert.deepEqual(attribute.array, other.geometry.getAttribute(key).array);
  }
});

test('shells lift from open water on both sides, with even the longest ember arc clear of the bridge', () => {
  const find = coarseLocator(track), span = FIREWORKS.stars * FIREWORKS.trail + FIREWORKS.streak;
  const positions = display().cloud.geometry.getAttribute('position');
  const sides = new Set<number>();
  FIREWORKS.shells.forEach((shell, i) => {
    const x = positions.getX(i * span), z = positions.getZ(i * span);
    const here = frameAlong(track, shell.station, { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 });
    const lateral = (x - here.x) * here.nx + (z - here.z) * here.nz;
    const reach = shell.speed * FIREWORKS.radius[1] / FIREWORKS.drag + FIREWORKS.drift * FIREWORKS.lifetime[1];
    assert.ok(groundAt(find(x, z), x, z) < LAND.seaLevel);
    assert.ok(Math.abs(lateral) - reach > track.wallOffset);
    sides.add(Math.sign(lateral));
  });
  assert.equal(sides.size, 2);
});

test('the display fades with night, advances while parked, and restarts at the correct phase on a rescue or new lap', () => {
  const { group, update, value } = display();
  assert.equal(group.visible, false);
  update(view(1300, 0));
  assert.equal(group.visible, false);
  update(view(800));
  assert.equal(group.visible, false);
  update(view(1300));
  assert.equal(group.visible, true);
  assert.equal(value('uLight'), 1);
  assert.equal(value('uHeight'), 1080);
  const start = value('uClock');
  update(view(1300));
  assert.ok(value('uClock') > start);
  update(view(1300, 1, 2));
  assert.ok(value('uClock') > start);
  update(view(800));
  update(view(1480));
  assert.ok(value('uLight') > 0 && value('uLight') < 1);
  update(view(1300));
  assert.ok(value('uLight') > 0 && value('uLight') < 1);
  for (let i = 0; i < 35; i++) update(view(1300));
  assert.ok(Math.abs(value('uClock') - start - 36 / 60) < 1e-5);
  assert.equal(value('uLight'), 1);
  update(view(1550));
  assert.equal(group.visible, false);
});
