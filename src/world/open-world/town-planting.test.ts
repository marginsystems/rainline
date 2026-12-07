import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { TOWN, townCrossings } from '../../../sim/world/town.ts';
import { blocksNear, buildWorld } from '../../../sim/world/world.ts';
import { hillsHeightAt } from './lush-grass.ts';
import { garageApronDistance, STREET_EDGE } from './town-curbs.ts';
import { inPark, planTownPlanting } from './town-planting.ts';

test('garage yards leave the paved approach clear and keep landscaping on the lot', () => {
  const world = buildWorld(MALIBU);
  const crossings = townCrossings(world);
  const yard = planTownPlanting(world, crossings);
  assert.deepEqual(planTownPlanting(world, crossings), yard);
  for (const id of ['downtown', 'harbor']) {
    const garage = world.garages.find((at) => at.id === id);
    assert.ok(garage);
    const byBay = (at: { x: number; z: number }): boolean => Math.hypot(at.x - garage.x, at.z - garage.z) < 20;
    assert.ok(yard.trees.some(byBay), id);
    assert.ok(yard.beds.some(byBay), id);
    assert.ok(yard.bins.some(byBay), id);
  }
  assert.ok(yard.trees.some(({ x, z }) => Math.abs(x - 200) < 36 && Math.abs(z - 120) < 95));
  for (const spot of [...yard.trees, ...yard.beds, ...yard.bins]) {
    assert.equal(onAnyRoad(world.index, spot.x, spot.z, TOWN.sidewalkWidth), null);
    assert.ok(world.garages.every((garage) => garageApronDistance(garage, spot.x, spot.z) > 1));
  }
  for (const tree of yard.trees) {
    const hill = hillsHeightAt(world.mounds, tree.x, tree.z);
    const ground = hill > 0 ? hill : STREET_EDGE.gradeY;
    assert.ok(tree.y <= ground && ground - tree.y < 0.1);
  }
});

test('each park has reproducible groves with clearance for crowns and ramp traffic', () => {
  const world = buildWorld(MALIBU);
  const crossings = townCrossings(world);
  const parkTrees = planTownPlanting(world, crossings).trees.filter(tree => tree.canopyRadius !== undefined && inPark(world, tree.x, tree.z));
  const reversed = { ...world, map: { ...world.map, parks: [...world.map.parks].reverse() } };
  assert.deepEqual(parkTrees.sort((a, b) => a.x - b.x), planTownPlanting(reversed, crossings).trees.filter(tree => tree.canopyRadius !== undefined && inPark(world, tree.x, tree.z)).sort((a, b) => a.x - b.x));
  for (const [x, z] of world.map.parks) assert.ok(parkTrees.filter(tree => Math.hypot(tree.x - x, tree.z - z) <= 75).length >= 5);
  for (const tree of parkTrees) {
    for (const other of parkTrees) if (tree !== other) assert.ok(Math.hypot(tree.x - other.x, tree.z - other.z) >= (tree.canopyRadius ?? 0) + (other.canopyRadius ?? 0));
    for (const ramp of world.ramps) {
      const dx = tree.x - ramp.x, dz = tree.z - ramp.z;
      assert.ok(Math.abs(dx * Math.sin(ramp.yaw) + dz * Math.cos(ramp.yaw)) > ramp.length / 2 + 25
        || Math.abs(dx * Math.cos(ramp.yaw) - dz * Math.sin(ramp.yaw)) > ramp.width / 2 + 6);
    }
  }
});

test('commercial verges grow street trees with room for their crowns and access to shop doors', () => {
  const world = buildWorld(MALIBU);
  const crossings = townCrossings(world);
  const trees = planTownPlanting(world, crossings).trees.filter(tree => tree.canopyRadius !== undefined && !inPark(world, tree.x, tree.z));
  for (const side of [-1, 1]) {
    assert.ok(trees.some(tree => (tree.x - 200) * side > 0 && Math.abs(tree.x - 200) < 18 && tree.z > 20 && tree.z < 200));
  }
  for (const tree of trees) {
    const radius = tree.canopyRadius ?? 0;
    assert.equal(onAnyRoad(world.index, tree.x, tree.z, TOWN.sidewalkWidth), null);
    for (const id of blocksNear(world, tree.x, tree.z, radius)) {
      const block = world.blocks[id];
      assert.ok(block);
      const dx = Math.max(block.minX - tree.x, 0, tree.x - block.maxX), dz = Math.max(block.minZ - tree.z, 0, tree.z - block.maxZ);
      assert.ok(Math.hypot(dx, dz) >= radius);
    }
    for (const door of world.storefronts.values()) assert.ok(Math.hypot(tree.x - door.x, tree.z - door.z) >= door.width / 2 + radius);
  }
});
