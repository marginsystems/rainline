import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { CHASE_VIEW, NATIVE_HEIGHT_PIXELS, pixelsAcross } from '../../render/pixel-footprint.ts';
import { BUILDING_SERVICES, planBuildingServices, SERVICE_PARTS, serviceGroundOpen, serviceMatrix, spoutShowRadius, spoutVisible } from './building-services.ts';

const world = buildWorld(MALIBU);
const items = planBuildingServices(world);

test('every downspout runs from its base to a head at the roof line', () => {
  const count = (part: number): number => items.filter((item) => item.part === part).length;
  assert.ok(count(SERVICE_PARTS.pipe) > 200);
  assert.equal(count(SERVICE_PARTS.pipe), count(SERVICE_PARTS.pipeBase));
  assert.equal(count(SERVICE_PARTS.pipe), count(SERVICE_PARTS.pipeHead));
  for (const pipe of items.filter((item) => item.part === SERVICE_PARTS.pipe)) {
    const head = items.find((item) => item.part === SERVICE_PARTS.pipeHead && item.x === pipe.x && item.z === pipe.z);
    assert.ok(head);
    assert.ok(Math.abs(pipe.y + pipe.stretch + BUILDING_SERVICES.headDrop - head.y) < 1e-9);
    assert.ok(pipe.stretch > 1);
  }
});

test('services sit on building faces over open ground, facing out', () => {
  assert.ok(items.some((item) => item.part === SERVICE_PARTS.meters));
  assert.ok(items.some((item) => item.part === SERVICE_PARTS.gas));
  assert.ok(items.some((item) => item.part === SERVICE_PARTS.condenser));
  for (const item of items) {
    const block = world.blocks.find((candidate) => item.x >= candidate.minX - 1e-6 && item.x <= candidate.maxX + 1e-6 && item.z >= candidate.minZ - 1e-6 && item.z <= candidate.maxZ + 1e-6
      && (Math.abs(item.x - candidate.minX) < 1e-6 || Math.abs(item.x - candidate.maxX) < 1e-6 || Math.abs(item.z - candidate.minZ) < 1e-6 || Math.abs(item.z - candidate.maxZ) < 1e-6));
    assert.ok(block);
    const out = new THREE.Vector3(0, 0, 1).transformDirection(serviceMatrix(item, new THREE.Matrix4()));
    assert.ok(serviceGroundOpen(world, item.x + out.x * BUILDING_SERVICES.probe, item.z + out.z * BUILDING_SERVICES.probe));
  }
});

test('ground pieces keep clear of each other', () => {
  const grounded = items.filter((item) => item.part === SERVICE_PARTS.condenser || item.part === SERVICE_PARTS.meters);
  for (const [index, item] of grounded.entries()) {
    for (const other of grounded.slice(index + 1)) assert.ok(Math.hypot(other.x - item.x, other.z - item.z) > 0.5);
  }
  for (const url of [BUILDING_SERVICES.url, BUILDING_SERVICES.shadowUrl]) assert.ok(existsSync(new URL(`../../../public/${url}`, import.meta.url)));
});

test('a downspout shares one tint from base to head', () => {
  for (const pipe of items.filter((item) => item.part === SERVICE_PARTS.pipe)) {
    const ends = items.filter((item) => (item.part === SERVICE_PARTS.pipeBase || item.part === SERVICE_PARTS.pipeHead) && item.x === pipe.x && item.z === pipe.z);
    assert.equal(ends.length, 2);
    for (const end of ends) assert.equal(end.tint, pipe.tint);
  }
});

test('nearly every building that takes a meter bank gets one', () => {
  const kinds: readonly string[] = BUILDING_SERVICES.meterKinds;
  const eligible = world.blocks.filter((block) => !block.streetBuilding && !block.openingLot && kinds.includes(block.kind)).length;
  const meters = items.filter((item) => item.part === SERVICE_PARTS.meters).length;
  assert.ok(meters <= eligible);
  assert.ok(meters >= eligible * 0.98, `${meters} of ${eligible}`);
});

test('downspouts are hidden before they shrink under a pixel', () => {
  const radius = Math.min(spoutShowRadius(), BUILDING_SERVICES.showRadius);
  assert.ok(pixelsAcross(BUILDING_SERVICES.spoutWidth, radius, CHASE_VIEW.widestFovDegrees, NATIVE_HEIGHT_PIXELS) >= 0.999);
  assert.ok(radius < BUILDING_SERVICES.showRadius);
  assert.deepEqual([...BUILDING_SERVICES.spoutParts].sort(), [SERVICE_PARTS.pipe, SERVICE_PARTS.pipeBase, SERVICE_PARTS.pipeHead].sort());
  const spout = items.find((item) => item.part === SERVICE_PARTS.pipeHead);
  assert.ok(spout);
  assert.ok(spoutVisible([spout], spout.x + radius - 0.5, spout.z, radius));
  assert.ok(!spoutVisible([spout], spout.x + radius + 0.5, spout.z, radius));
});
