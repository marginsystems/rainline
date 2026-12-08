import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { blocksNear, buildWorld } from '../../../sim/world/world.ts';
import { contactDecals, FIELD_SCRUB, fieldScrubDensity, groundNormal, HILL_SHRUBS, planFieldScrub, planHillShrubs, shrubBatch, thicketDensity, valueNoise } from './hill-shrubs.ts';
import { grassMaskAt, hillsHeightAt } from './lush-grass.ts';

const world = buildWorld(MALIBU);
const shrubs = planHillShrubs(world);

test('chaparral fills the tall hills, rooted in the slope and clear of the roads', () => {
  assert.ok(shrubs.length > 20_000);
  const tall = world.mounds.filter((mound) => mound.height >= HILL_SHRUBS.minHillHeight);
  for (const shrub of shrubs) {
    const host = tall.find((mound) => Math.hypot((shrub.x - mound.x) / mound.rx, (shrub.z - mound.z) / mound.rz) <= HILL_SHRUBS.ring[1]);
    assert.ok(host);
    const frame = HILL_SHRUBS.frames[shrub.variant] ?? 0;
    const sunk = hillsHeightAt(world.mounds, shrub.x, shrub.z) - shrub.y;
    assert.ok(Math.abs(sunk - HILL_SHRUBS.sink * frame * shrub.scale) < 1e-9);
    assert.equal(onAnyRoad(world.index, shrub.x, shrub.z, HILL_SHRUBS.roadMargin), null);
    assert.ok(shrub.scale >= HILL_SHRUBS.scale[0] && shrub.scale <= HILL_SHRUBS.scale[1]);
  }
  for (const mound of tall) assert.ok(shrubs.some((shrub) => Math.hypot(shrub.x - mound.x, shrub.z - mound.z) < Math.max(mound.rx, mound.rz)));
});

test('shrubs gather in thickets with open gaps between them', () => {
  const samples = Array.from({ length: 400 }, (_, i) => thicketDensity(-800 + (i % 20) * 9.1, -400 + Math.floor(i / 20) * 9.1));
  assert.ok(samples.filter((value) => value === 0).length > 40);
  assert.ok(samples.filter((value) => value === 1).length > 40);
  for (let i = 0; i < 50; i++) {
    const value = valueNoise(i * 0.37, i * 0.91, 3);
    assert.ok(value >= 0 && value <= 1);
  }
  const variants = new Set(shrubs.map((shrub) => shrub.variant));
  assert.equal(variants.size, HILL_SHRUBS.frames.length);
  assert.ok(shrubs.some((shrub) => shrub.tint[2] < shrub.tint[1] * 0.69));
});

test('the plan repeats exactly and builds one instanced impostor batch that casts shadows', () => {
  assert.deepEqual(planHillShrubs(world).slice(0, 50), shrubs.slice(0, 50));
  const mesh = shrubBatch(shrubs, { lit: new THREE.MeshStandardMaterial(), depth: new THREE.MeshDepthMaterial() });
  assert.equal(mesh.count, shrubs.length);
  assert.ok(mesh.castShadow && mesh.customDepthMaterial);
  assert.equal(mesh.geometry.getAttribute('aShrub').count, shrubs.length);
});

test('the baked impostor atlases ship', () => {
  for (const url of [HILL_SHRUBS.colourUrl, HILL_SHRUBS.normalUrl, HILL_SHRUBS.contactUrl]) assert.ok(existsSync(`public/${url}`));
});

test('the flats carry sparse clumps of smaller, drier scrub clear of roads, town and the hill thickets', () => {
  const field = planFieldScrub(world);
  assert.ok(field.length > 5000 && field.length < shrubs.length);
  const tall = world.mounds.filter((mound) => mound.height >= HILL_SHRUBS.minHillHeight);
  for (const shrub of field) {
    assert.equal(onAnyRoad(world.index, shrub.x, shrub.z, FIELD_SCRUB.roadMargin), null);
    assert.equal(blocksNear(world, shrub.x, shrub.z, FIELD_SCRUB.townClearance).length, 0);
    assert.ok(grassMaskAt(world, shrub.x, shrub.z).density >= FIELD_SCRUB.minGrass);
    assert.ok(!tall.some((mound) => Math.hypot((shrub.x - mound.x) / mound.rx, (shrub.z - mound.z) / mound.rz) < HILL_SHRUBS.ring[1]));
    assert.ok(shrub.scale <= FIELD_SCRUB.scale[1]);
  }
  const dry = field.filter((shrub) => shrub.tint[2] < shrub.tint[1] * 0.69).length;
  assert.ok(dry > field.length * 0.4 && dry < field.length * 0.6);
  const open = Array.from({ length: 400 }, (_, i) => fieldScrubDensity(-900 + (i % 20) * 23, -300 + Math.floor(i / 20) * 23)).filter((value) => value === 0).length;
  assert.ok(open > 200);
});

test('each shrub sits in a baked contact shadow laid on the slope beneath it', () => {
  const sample = shrubs.slice(0, 400);
  const decals = contactDecals(world, sample, new THREE.MeshBasicMaterial());
  assert.equal(decals.count, sample.length);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
  sample.forEach((shrub, index) => {
    decals.getMatrixAt(index, matrix);
    matrix.decompose(position, rotation, scale);
    assert.ok(Math.hypot(position.x - shrub.x, position.z - shrub.z) < 1e-3);
    assert.ok(Math.abs(position.y - hillsHeightAt(world.mounds, shrub.x, shrub.z) - HILL_SHRUBS.contactLift) < 1e-3);
    const reach = (HILL_SHRUBS.frames[shrub.variant] ?? 0) * shrub.scale * HILL_SHRUBS.contactReach;
    assert.ok(Math.abs(scale.x - reach) < 1e-4 && Math.abs(scale.z - reach) < 1e-4);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);
    assert.ok(up.dot(groundNormal(world, shrub.x, shrub.z)) > 0.999);
  });
  assert.ok(sample.some((shrub) => groundNormal(world, shrub.x, shrub.z).y < 0.9));
});

test('the contact shadow bake covers the same reach the decals are drawn at', () => {
  const bake = readFileSync(new URL('../../../blender/bake_contact.py', import.meta.url), 'utf8');
  const pinned = /^CONTACT_REACH = ([\d.]+)$/m.exec(bake);
  assert.ok(pinned, 'bake_contact.py pins CONTACT_REACH');
  assert.equal(Number(pinned[1]), HILL_SHRUBS.contactReach);
});
