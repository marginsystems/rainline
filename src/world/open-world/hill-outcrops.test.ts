import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { HILL_OUTCROPS, planHillOutcrops, rockMatrix } from './hill-outcrops.ts';
import { hillsHeightAt } from './lush-grass.ts';

const world = buildWorld(MALIBU);

test('outcrops cluster on the taller hills, clear of roads and blocks', () => {
  const rocks = planHillOutcrops(world);
  assert.ok(rocks.length > 30 && rocks.length < 400, `${rocks.length} rocks`);
  for (const rock of rocks) {
    assert.ok(!onAnyRoad(world.index, rock.x, rock.z, HILL_OUTCROPS.roadMargin));
    assert.ok(hillsHeightAt(world.mounds, rock.x, rock.z) > 0);
    assert.ok(!world.blocks.some((block) => rock.x > block.minX && rock.x < block.maxX && rock.z > block.minZ && rock.z < block.maxZ));
  }
  assert.deepEqual(planHillOutcrops(world), rocks);
});

test('every rock is sunk into the slope and leans with it', () => {
  for (const rock of planHillOutcrops(world)) {
    const ground = hillsHeightAt(world.mounds, rock.x, rock.z);
    const top = rock.y + HILL_OUTCROPS.height * rock.scale;
    assert.ok(rock.y < ground, 'the base is buried');
    assert.ok(top > ground, 'the crown shows');
    const up = new THREE.Vector3(0, 1, 0).applyMatrix4(new THREE.Matrix4().extractRotation(rockMatrix(rock)));
    assert.ok(up.y > Math.cos(1.1), 'no rock is tipped onto its side');
  }
});

test('the baked outcrop scan ships', () => {
  assert.ok(existsSync(new URL(`../../../public/${HILL_OUTCROPS.url}`, import.meta.url)));
});
