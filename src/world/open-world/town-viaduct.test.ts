import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { TOWN, townBridge } from '../../../sim/world/town.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { highwayApproaches, viaductParts, VIADUCT } from './town-viaduct.ts';

const world = buildWorld(MALIBU);

test('viaduct girders and light fixtures preserve the signed clear height over the road', () => {
  const bridge = townBridge(world);
  assert.ok(bridge);
  const plan = viaductParts(bridge);
  const across = (x: number, z: number) => (x - bridge.x) * bridge.nx + (z - bridge.z) * bridge.nz;
  const overhead = [...plan.structure, ...plan.framing, ...plan.fixtures].filter((part) => Math.abs(across(part.x, part.z)) - part.size[0] / 2 < bridge.road.halfWidth);
  assert.ok(overhead.length >= 6);
  assert.ok(overhead.every((part) => part.y - part.size[1] / 2 >= TOWN.bridge.clearance - 1e-9));
  assert.equal(plan.stairRails.length, 4);
  assert.ok(plan.stairRails.every((part) => Math.abs(across(part.x, part.z)) > bridge.road.halfWidth + TOWN.sidewalkWidth));
  const riser = (TOWN.bridge.clearance + VIADUCT.deck) / VIADUCT.stairs;
  assert.ok(riser >= 0.15 && riser < 0.21);
});

test('the highway gains a limited number of signed, delineated approaches', () => {
  const { rails, markers, boards } = highwayApproaches(world.loop);
  assert.ok(rails.length > markers.length && markers.length > 15);
  assert.equal(boards.length, 3);
  assert.ok(boards.every((board) => board.point.road === world.loop && board.subtitle.length > 12));
});
