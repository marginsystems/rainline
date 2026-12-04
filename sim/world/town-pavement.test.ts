import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from './malibu.ts';
import { planPavement, PAVEMENT, potholeDepth } from './town-pavement.ts';
import { buildWorld, groundHeight } from './world.ts';

const world = buildWorld(MALIBU);

test('Malibu has lane-bounded deterministic road repairs and shallow potholes near each district', () => {
  const { defects } = world.pavement;
  assert.deepEqual(defects, planPavement(world.roads, true).defects);
  assert.deepEqual(planPavement(world.roads, false).defects, []);
  assert.ok(defects.some((defect) => defect.roadId === 'coast-loop' && defect.kind === 'seam'));
  assert.ok(defects.some((defect) => defect.roadId === 'harbor' && defect.kind === 'pothole'));
  assert.ok(defects.some((defect) => defect.roadId === 'avenue-0' && defect.kind === 'pothole'));
  assert.ok(defects.every((defect) => {
    const road = world.roads.find((candidate) => candidate.id === defect.roadId);
    return !!road && Math.abs(defect.lateral) + defect.width / 2 < road.halfWidth && defect.depth <= PAVEMENT.maxDepth;
  }));
});

test('pothole deflection is centered under its visible patch and tapers to zero at its rim', () => {
  const hole = world.pavement.defects.find((defect) => defect.kind === 'pothole' && defect.roadId === 'harbor');
  assert.ok(hole);
  const nx = Math.cos(hole.yaw), nz = -Math.sin(hole.yaw);
  const before = potholeDepth(world.pavement, hole.x, hole.z);
  assert.equal(before, hole.depth);
  const halfway = potholeDepth(world.pavement, hole.x + nx * hole.width * 0.37, hole.z + nz * hole.width * 0.37);
  assert.ok(halfway > 0 && halfway < before);
  assert.equal(potholeDepth(world.pavement, hole.x + nx * hole.width * 0.51, hole.z + nz * hole.width * 0.51), 0);
  assert.equal(groundHeight(world, hole.x, hole.z), -hole.depth);
});
