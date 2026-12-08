import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld, sandStartAt, shoreAt } from '../../../sim/world/world.ts';
import { BEACH_DRESSING, BEACH_PROP_MODELS, beachPropPlacements, planBeachProps, sandHeight } from './beach-dressing.ts';
import { publicBeachAccess } from './beachfront.ts';

const world = buildWorld(MALIBU);
const SEA_LEVEL = -0.32;
const open = { towels: [], access: [] };

test('the beach gets driftwood, cobbles and shore rocks, off roads and lots', () => {
  const props = planBeachProps(world, open);
  for (const model of BEACH_PROP_MODELS) assert.ok(props.some((prop) => prop.model === model), model);
  for (const prop of props) {
    assert.equal(onAnyRoad(world.index, prop.x, prop.z, BEACH_DRESSING.roadMargin), null);
    assert.ok(!world.blocks.some((block) => prop.x > block.minX && prop.x < block.maxX && prop.z > block.minZ && prop.z < block.maxZ));
    assert.ok(prop.z > sandStartAt(world, prop.x));
  }
});

test('driftwood stays up the beach and shore rocks sit at the waterline', () => {
  for (const prop of planBeachProps(world, open)) {
    const back = shoreAt(world.map, prop.x) - prop.z;
    const [near, far] = BEACH_DRESSING.rules[prop.model].band;
    assert.ok(back >= near - 1e-9 && back <= far + 1e-9, `${prop.model} ${back}`);
  }
});

test('props keep clear of towels and beach access paths', () => {
  const props = planBeachProps(world, open);
  const first = props[0];
  assert.ok(first);
  const access = publicBeachAccess(world);
  const kept = planBeachProps(world, { towels: [{ x: first.x, z: first.z }], access });
  assert.ok(!kept.some((prop) => Math.hypot(prop.x - first.x, prop.z - first.z) < BEACH_DRESSING.towelClearance));
  for (const prop of kept) for (const path of access) assert.ok(Math.abs(prop.x - path.x) >= path.width / 2 + BEACH_DRESSING.accessClearance);
});

test('the plan is the same every boot and props sink into the sand', () => {
  const first = planBeachProps(world, open);
  assert.deepEqual(first, planBeachProps(world, open));
  for (const placement of beachPropPlacements(world, first, SEA_LEVEL)) assert.ok(placement.y < sandHeight(world, placement.x, placement.z, SEA_LEVEL));
});

test('the sand slopes down to sea level at the shore', () => {
  const x = 0, shore = shoreAt(world.map, x);
  assert.equal(sandHeight(world, x, shore + 3, SEA_LEVEL), SEA_LEVEL);
  assert.ok(sandHeight(world, x, shore - BEACH_DRESSING.wetMetres - 1, SEA_LEVEL) > sandHeight(world, x, shore - 1, SEA_LEVEL));
});

test('every beach prop ships as a binary glTF', () => {
  for (const model of BEACH_PROP_MODELS) {
    const glb = readFileSync(new URL(`../../../public/models/scenery/${model}.glb`, import.meta.url));
    assert.equal(glb.subarray(0, 4).toString('ascii'), 'glTF');
  }
  const shadow = readFileSync(new URL('../../../public/models/scenery/driftwood-a-shadow.png', import.meta.url));
  assert.equal(shadow.subarray(1, 4).toString('ascii'), 'PNG');
});
