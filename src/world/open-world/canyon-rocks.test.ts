import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { hillsHeightAt } from './lush-grass.ts';
import { CANYON_ROCK_MODELS, CANYON_ROCKS, canyonRockPlacements, planCanyonRocks } from './canyon-rocks.ts';
import { planUtilityPoles } from './utility-poles.ts';

const world = buildWorld(MALIBU);

test('Latigo Canyon gets roadside rocks that stay off every road and lot', () => {
  const rocks = planCanyonRocks(world);
  assert.ok(rocks.length > 80);
  for (const rock of rocks) {
    assert.equal(onAnyRoad(world.index, rock.x, rock.z, CANYON_ROCKS.roadMargin), null);
    assert.ok(!world.blocks.some((block) => rock.x > block.minX && rock.x < block.maxX && rock.z > block.minZ && rock.z < block.maxZ));
  }
});

test('the rock plan is the same on every boot and uses every scanned boulder', () => {
  const first = planCanyonRocks(world), second = planCanyonRocks(world);
  assert.deepEqual(first, second);
  for (const model of CANYON_ROCK_MODELS) assert.ok(first.some((rock) => rock.model === model));
});

test('rocks sink a little into the ground so no edge floats', () => {
  for (const placement of canyonRockPlacements(world, planCanyonRocks(world))) assert.ok(placement.y < hillsHeightAt(world.mounds, placement.x, placement.z));
  const flat = canyonRockPlacements(world, [{ model: 'boulder-b', x: 0, z: -2000, yaw: 0, scale: 1 }])[0];
  assert.ok(flat && Math.abs(flat.y + CANYON_ROCKS.heights['boulder-b'] * CANYON_ROCKS.sinkShare) < 1e-9);
});

test('every boulder ships as a binary glTF with its baked ground shadow', () => {
  for (const model of CANYON_ROCK_MODELS) {
    const glb = readFileSync(new URL(`../../../public/models/scenery/${model}.glb`, import.meta.url));
    assert.equal(glb.subarray(0, 4).toString('ascii'), 'glTF');
    const shadow = readFileSync(new URL(`../../../public/models/scenery/${model}-shadow.png`, import.meta.url));
    assert.equal(shadow.subarray(1, 4).toString('ascii'), 'PNG');
  }
});

test('no boulder sits on a utility pole base', () => {
  const poles = planUtilityPoles(world);
  for (const rock of planCanyonRocks(world)) {
    const clearance = CANYON_ROCKS.poleClearance + CANYON_ROCKS.footprints[rock.model] * rock.scale;
    for (const pole of poles) assert.ok(Math.hypot(pole.x - rock.x, pole.z - rock.z) >= clearance, `${rock.model} at ${rock.x}, ${rock.z}`);
  }
});
