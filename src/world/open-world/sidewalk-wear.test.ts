import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { SIDEWALK_WEAR, walkSeedOffset, wearGlsl } from './sidewalk-wear.ts';
import { STREET_EDGE } from './town-curbs.ts';

const world = buildWorld(MALIBU);

test('seed offsets keep slab joints aligned and vary between sidewalks', () => {
  const offsets = world.roads.filter((road) => road.kind === 'street').flatMap((road) => [walkSeedOffset(road, -1), walkSeedOffset(road, 1)]);
  for (const offset of offsets) {
    const slabs = offset / STREET_EDGE.walkJointMetres;
    assert.ok(Math.abs(slabs - Math.round(slabs)) < 1e-9);
    assert.ok(offset >= 0 && offset < SIDEWALK_WEAR.seedSlots * SIDEWALK_WEAR.seedMetres);
  }
  assert.ok(new Set(offsets).size >= Math.min(offsets.length, SIDEWALK_WEAR.seedSlots) / 2);
});

test('apron shift clears every sidewalk width so aprons skip the edge bands', () => {
  assert.ok(SIDEWALK_WEAR.apronShift / 2 > SIDEWALK_WEAR.slabWidth + SIDEWALK_WEAR.edgeBand);
  assert.ok(Number.isInteger(SIDEWALK_WEAR.apronShift / STREET_EDGE.tileMetres));
});

test('wear shader samples both baked maps with explicit gradients', () => {
  const glsl = wearGlsl(STREET_EDGE.tileMetres, STREET_EDGE.walkJointMetres, 0.22);
  assert.match(glsl, /textureGrad\(uWearAtlas/);
  assert.match(glsl, /textureGrad\(uWearEdges/);
  assert.ok(existsSync(`public/${SIDEWALK_WEAR.atlasUrl}`));
  assert.ok(existsSync(`public/${SIDEWALK_WEAR.edgesUrl}`));
});
