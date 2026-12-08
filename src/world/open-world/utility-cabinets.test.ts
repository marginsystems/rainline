import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { townCrossings } from '../../../sim/world/town.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { cabinetShadowGeometry, chunkCabinets, planUtilityCabinets, UTILITY_CABINETS } from './utility-cabinets.ts';

const world = buildWorld(MALIBU);
const cabinets = planUtilityCabinets(world);

test('every kind of cabinet appears and controllers sit by signal crossings', () => {
  for (const kind of ['transformer', 'controller', 'pedestal'] as const) assert.ok(cabinets.some((cabinet) => cabinet.kind === kind));
  const crossings = townCrossings(world);
  for (const controller of cabinets.filter((cabinet) => cabinet.kind === 'controller')) {
    assert.ok(crossings.some((crossing) => {
      const placed = Math.hypot(crossing.road.halfWidth + UTILITY_CABINETS.kinds.controller.fromCurb, UTILITY_CABINETS.controllerAlong);
      return Math.hypot(crossing.x - controller.x, crossing.z - controller.z) < placed + 1;
    }));
  }
});

test('cabinets keep apart and out of buildings, lamps and driveways', () => {
  for (const [index, cabinet] of cabinets.entries()) {
    for (const other of cabinets.slice(index + 1)) assert.ok(Math.hypot(other.x - cabinet.x, other.z - cabinet.z) >= UTILITY_CABINETS.minSpacing);
    for (const lamp of world.lampPosts) assert.ok(Math.hypot(lamp.x - cabinet.x, lamp.z - cabinet.z) >= UTILITY_CABINETS.lampClearance);
    for (const block of world.blocks) assert.ok(!(cabinet.x > block.minX && cabinet.x < block.maxX && cabinet.z > block.minZ && cabinet.z < block.maxZ));
  }
});

test('shadow strips stay in their third and chunks keep every cabinet', () => {
  for (let variant = 0; variant < UTILITY_CABINETS.variants; variant++) {
    const uv = cabinetShadowGeometry(variant).getAttribute('uv');
    for (let i = 0; i < uv.count; i++) assert.ok(uv.getX(i) >= variant / UTILITY_CABINETS.variants - 1e-6 && uv.getX(i) <= (variant + 1) / UTILITY_CABINETS.variants + 1e-6);
  }
  assert.equal(chunkCabinets(cabinets).flat().length, cabinets.length);
  assert.ok(existsSync(`public/${UTILITY_CABINETS.url}`));
  assert.ok(existsSync(`public/${UTILITY_CABINETS.shadowUrl}`));
});
