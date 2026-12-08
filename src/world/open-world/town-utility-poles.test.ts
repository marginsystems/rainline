import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { clearOfCrossStreets, planTownPoles, planTownWires, poleMatrix, spanned, TOWN_POLES } from './town-utility-poles.ts';

const world = buildWorld(MALIBU);
const poles = planTownPoles(world);
const wires = planTownWires(world, poles);

test('poles line the town streets in all three fits', () => {
  assert.ok(poles.length > 150);
  assert.deepEqual([...new Set(poles.map((pole) => pole.variant))].sort(), [0, 1, 2]);
  const roads = new Set(poles.map((pole) => pole.road));
  for (const id of roads) assert.equal(world.roads.find((road) => road.id === id)?.kind, 'street');
});

test('poles stand on the sidewalk clear of lanes, cross streets, lamps and buildings', () => {
  for (const pole of poles) {
    const road = world.roads.find((candidate) => candidate.id === pole.road);
    assert.ok(road);
    assert.equal(onAnyRoad(world.index, pole.x, pole.z, TOWN_POLES.laneMargin), null);
    assert.ok(clearOfCrossStreets(world, road, pole.x, pole.z));
    for (const lamp of world.lampPosts) assert.ok(Math.hypot(lamp.x - pole.x, lamp.z - pole.z) >= TOWN_POLES.lampClearance);
    for (const block of world.blocks) assert.ok(!(pole.x > block.minX && pole.x < block.maxX && pole.z > block.minZ && pole.z < block.maxZ));
  }
});

test('crossarms run across the street and the pole stays upright', () => {
  const matrix = new THREE.Matrix4();
  for (const pole of poles) {
    poleMatrix(pole, matrix);
    const across = new THREE.Vector3(1, 0, 0).transformDirection(matrix);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(matrix);
    assert.ok(Math.abs(across.x * pole.across[0] + across.z * pole.across[1]) > 0.99);
    assert.ok(up.y > 0.999);
  }
});

test('spans join neighbours and every wire hangs well above the street', () => {
  const spans = poles.filter((pole, i) => {
    const next = poles[i + 1];
    return !!next && spanned(pole, next);
  });
  assert.ok(spans.length > poles.length * 0.8);
  assert.ok(wires.length >= spans.length * 7 * TOWN_POLES.pieces);
  for (const segment of wires) {
    assert.ok(segment.from[1] > 2.2 && segment.to[1] > 2.2);
    assert.ok(segment.width > 0 && segment.width < 0.05);
    assert.ok(Math.hypot(segment.to[0] - segment.from[0], segment.to[2] - segment.from[2]) < TOWN_POLES.maxSpan / TOWN_POLES.pieces + 0.5);
  }
});

test('the pole model ships', () => {
  assert.ok(existsSync(new URL(`../../../public/${TOWN_POLES.url}`, import.meta.url)));
});
