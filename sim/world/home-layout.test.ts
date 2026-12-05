import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOME } from './home-layout.ts';
import { MALIBU } from './malibu.ts';
import { buildWorld, shoreAt, surfaceAt } from './world.ts';

test('each Malibu house has aligned shell openings and a walkable passage between rooms', () => {
  const world = buildWorld(MALIBU);
  const houses = world.blocks.filter((block) => block.kind === 'house');
  assert.ok(houses.length > 10);
  assert.equal(houses.length, world.homes.size);
  const entrances = new Set<number>();
  for (const house of houses) {
    const layout = world.homes.get(house);
    assert.ok(layout);
    entrances.add(Math.sign(layout.entry.x));
    const overlapsWall = (x: number, y: number, z: number): boolean => layout.shell.some((wall) =>
      Math.abs(wall.x - x) < wall.width / 2 && Math.abs(wall.z - z) < wall.depth / 2 && y > wall.bottom && y < wall.top);
    for (const opening of [layout.entry, layout.window]) {
      assert.equal(overlapsWall(opening.x, (opening.top + opening.bottom) / 2, layout.depth / 2 - HOME.wall / 2), false);
      assert.ok(overlapsWall(opening.x, (opening.top + HOME.ceiling) / 2, layout.depth / 2 - HOME.wall / 2));
    }
    const [a, b] = layout.partitions;
    assert.ok(a && b);
    assert.ok(Math.abs(b.z - b.depth / 2 - a.z - a.depth / 2 - HOME.passageWidth) < 1e-6);
  }
  assert.equal(entrances.size, 2);
});

test('Malibu coves put surf closer to the highway and keep the beach ramps dry', () => {
  const world = buildWorld(MALIBU);
  for (const [x, z] of [[149, 520], [475, 520]] as const) {
    assert.ok(shoreAt(MALIBU, x) - z < 85);
    assert.equal(surfaceAt(world, x, shoreAt(MALIBU, x) - 1), 'sand');
    assert.equal(surfaceAt(world, x, shoreAt(MALIBU, x) + 1), 'water');
  }
  for (const ramp of MALIBU.ramps) assert.ok(ramp.z + ramp.width / 2 < shoreAt(MALIBU, ramp.x));
});
