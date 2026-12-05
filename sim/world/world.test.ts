import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from './malibu.ts';
import { onAnyRoad, roadSample } from './roads.ts';
import { buildWorld, circleOutOfBox, garageAt, groundHeight, nearestGarage, nearestRoadTo, pushOutOfBlocks, rampHeight, shoreAt, surfaceAt } from './world.ts';

const world = buildWorld(MALIBU);

test('Malibu has a coast loop, a downtown grid, a canyon, a harbor road and a pier', () => {
  const ids = world.roads.map((road) => road.id);
  for (const id of ['coast-loop', 'canyon', 'harbor', 'pier', 'avenue-0', 'street--80']) assert.ok(ids.includes(id), id);
  assert.ok(world.loop.length > 7000, `loop ${world.loop.length}`);
});

test('the city has buildings and none of them sits on a road', () => {
  assert.ok(world.blocks.length > 80, `${world.blocks.length} blocks`);
  for (const block of world.blocks) {
    for (const [x, z] of [[block.minX, block.minZ], [block.maxX, block.maxZ], [(block.minX + block.maxX) / 2, (block.minZ + block.maxZ) / 2]] as const) {
      assert.equal(onAnyRoad(world.index, x, z), null, `${block.kind} at ${x},${z}`);
    }
  }
});

test('no hill or building blocks a road', () => {
  for (const road of world.roads) {
    for (let i = 0; i < road.samples.length; i += 5) {
      const sample = roadSample(road, i);
      assert.equal(pushOutOfBlocks(world, sample.x, sample.z, 1), null, `${road.id} at ${i}`);
    }
  }
});

test('the canyon road bends hard enough to drift', () => {
  const canyon = world.roads.find((road) => road.id === 'canyon');
  assert.ok(canyon);
  const tightest = Math.max(...canyon.samples.map((sample) => Math.abs(sample.curvature)));
  assert.ok(1 / tightest < 60, `tightest radius ${1 / tightest}`);
});

test('the beach is sand between the highway and the sea', () => {
  assert.equal(surfaceAt(world, -120, 600), 'sand');
  assert.equal(surfaceAt(world, -120, shoreAt(MALIBU, -120) + 20), 'water');
  assert.equal(surfaceAt(world, 0, 520), 'road');
  assert.equal(surfaceAt(world, 100, 20), 'grass');
});

test('the pier is road over the water', () => {
  assert.equal(surfaceAt(world, 700, 720), 'road');
  assert.equal(groundHeight(world, 700, 720), 0);
  assert.ok(groundHeight(world, 760, 720) < 0);
});

test('the two waterfront cafes sit on dry land without narrowing the highway or pier', () => {
  const cafes = world.blocks.filter((block) => block.kind === 'cafe');
  assert.equal(cafes.length, MALIBU.shoreCafes?.length);
  for (const cafe of cafes) {
    const x = (cafe.minX + cafe.maxX) / 2, z = (cafe.minZ + cafe.maxZ) / 2;
    assert.equal(surfaceAt(world, x, z), 'sand');
    assert.ok(cafe.maxZ + 9 < shoreAt(MALIBU, x));
    assert.ok(pushOutOfBlocks(world, cafe.minX + 0.2, z, 1));
  }
});

test('a ramp rises from nothing to its height along its heading', () => {
  const ramp = MALIBU.ramps[0];
  assert.ok(ramp);
  const fx = Math.sin(ramp.yaw), fz = Math.cos(ramp.yaw);
  assert.ok(rampHeight(ramp, ramp.x - fx * ramp.length * 0.49, ramp.z - fz * ramp.length * 0.49) < 0.1);
  assert.ok(Math.abs(rampHeight(ramp, ramp.x + fx * ramp.length * 0.49, ramp.z + fz * ramp.length * 0.49) - ramp.height) < 0.1);
  assert.equal(rampHeight(ramp, ramp.x + fz * ramp.width, ramp.z - fx * ramp.width), 0);
});

test('a circle is pushed out of a box the short way', () => {
  const push = circleOutOfBox({ minX: 0, maxX: 10, minZ: 0, maxZ: 10 }, 11, 5, 2);
  assert.ok(push);
  assert.ok(Math.abs(push.x - 1) < 1e-9 && push.z === 0 && push.nx === 1);
  assert.equal(circleOutOfBox({ minX: 0, maxX: 10, minZ: 0, maxZ: 10 }, 13, 5, 2), null);
});

test('every garage pad is reachable off its road and has its building behind it', () => {
  assert.equal(world.garages.length, MALIBU.garages.length);
  for (const garage of world.garages) {
    assert.equal(garageAt(world, garage.x, garage.z), garage);
    assert.equal(pushOutOfBlocks(world, garage.x, garage.z, 1.2), null, garage.id);
    assert.equal(onAnyRoad(world.index, garage.exitX, garage.exitZ)?.id !== undefined, true, garage.id);
    assert.equal(nearestGarage(world, garage.x + 3, garage.z), garage);
  }
});

test('the world edge holds the car in', () => {
  const push = pushOutOfBlocks(world, MALIBU.bounds.maxX + 1, 0, 1);
  assert.ok(push && push.nx < 0);
  const corner = pushOutOfBlocks(world, MALIBU.bounds.minX - 5, MALIBU.bounds.minZ - 2, 1);
  assert.ok(corner && corner.nx > 0 && corner.nz === 0);
});

test('pushOutOfBlocks catches buildings straddling spatial cells and nearestRoadTo finds roads cleanly', () => {
  const block = world.blocks[0];
  assert.ok(block);
  const cx = (block.minX + block.maxX) / 2, cz = (block.minZ + block.maxZ) / 2;
  const hit = pushOutOfBlocks(world, block.minX - 0.5, cz, 2);
  assert.ok(hit && hit.depth > 0);
  const multiCell = pushOutOfBlocks(world, cx, cz, 90);
  assert.ok(multiCell && multiCell.depth > 0);
  const road = nearestRoadTo(world, 0, 520);
  assert.ok(road && road.distance < 5);
});
