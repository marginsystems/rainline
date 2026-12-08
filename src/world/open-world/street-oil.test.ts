import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { indexRoads, nearestRoad, onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { dripGeometry, laneRuns, planDrips, STREET_OIL } from './street-oil.ts';

const world = buildWorld(MALIBU);
const streets = world.roads.filter((road) => road.kind === 'street');

test('lane grime runs stop short of every junction', () => {
  for (const road of streets) {
    const others = indexRoads(world.roads.filter((other) => other !== road));
    const runs = laneRuns(world, road);
    assert.ok(runs.length > 0);
    for (const [from, to] of runs) {
      assert.ok(to > from);
      assert.ok((to - from) * road.spacing <= STREET_OIL.chunkMetres + road.spacing);
      for (let i = from; i <= to; i++) {
        const sample = road.samples[i];
        assert.ok(sample);
        assert.equal(onAnyRoad(others, sample.x, sample.z, STREET_OIL.laneCentre + STREET_OIL.laneWidth / 2 + STREET_OIL.junctionGap), null);
      }
    }
  }
});

test('oil drips sit in the lanes and gather before junctions', () => {
  const drips = planDrips(world);
  assert.ok(drips.length > 300);
  for (const drip of drips) {
    const hit = nearestRoad(world.index, drip.x, drip.z, 20);
    assert.ok(hit);
    assert.equal(hit.road.kind, 'street');
    assert.ok(Math.abs(Math.abs(hit.lateral) - STREET_OIL.laneCentre) <= STREET_OIL.dripJitter + 0.05);
  }
  const nearJunction = drips.filter((drip) => {
    const hit = nearestRoad(world.index, drip.x, drip.z, 20);
    if (!hit) return false;
    const others = indexRoads(world.roads.filter((other) => other !== hit.road));
    return !!onAnyRoad(others, drip.x, drip.z, STREET_OIL.approach[1] + STREET_OIL.laneCentre);
  });
  assert.ok(nearJunction.length > drips.length / 3);
});

test('each drip variant samples its own quarter of the atlas', () => {
  for (let variant = 0; variant < STREET_OIL.variants; variant++) {
    const uv = dripGeometry(variant).getAttribute('uv');
    const column = variant % 2, row = Math.floor(variant / 2);
    for (let i = 0; i < uv.count; i++) {
      assert.ok(uv.getX(i) >= column / 2 && uv.getX(i) <= (column + 1) / 2);
      assert.ok(uv.getY(i) >= row / 2 && uv.getY(i) <= (row + 1) / 2);
    }
  }
});

test('oil textures ship with the build', () => {
  assert.ok(existsSync(`public/${STREET_OIL.dripsUrl}`));
  assert.ok(existsSync(`public/${STREET_OIL.laneUrl}`));
});
