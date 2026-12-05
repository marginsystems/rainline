import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { roadSample } from '../../../sim/world/roads.ts';
import { buildWorld, shoreAt } from '../../../sim/world/world.ts';
import { bakeGrassField, grassMaskAt, hillsHeightAt, LUSH_GRASS, moundSurfaceHeight } from './lush-grass.ts';

const world = buildWorld(MALIBU);

test('grassMaskAt clears roads, buildings, garages, ramps, and beach sand while keeping open parks and hills lush', () => {
  const canyon = world.roads.find((road) => road.id === 'canyon');
  assert.ok(canyon);
  const midCanyon = roadSample(canyon, Math.floor(canyon.samples.length / 2));
  assert.equal(grassMaskAt(world, midCanyon.x, midCanyon.z).density, 0);

  const block = world.blocks[0];
  assert.ok(block);
  assert.equal(grassMaskAt(world, (block.minX + block.maxX) / 2, (block.minZ + block.maxZ) / 2).density, 0);

  const garage = world.garages[0];
  assert.ok(garage);
  assert.equal(grassMaskAt(world, garage.x, garage.z).density, 0);

  const ramp = world.ramps[0];
  assert.ok(ramp);
  assert.equal(grassMaskAt(world, ramp.x, ramp.z).density, 0);

  assert.equal(grassMaskAt(world, -120, shoreAt(MALIBU, -120) - 10).density, 0);

  const park = grassMaskAt(world, -300, 220);
  assert.ok(park.density > 0.9, `expected lush park grass, got ${park.density}`);

  const hill = MALIBU.mounds[1];
  assert.ok(hill);
  const onHill = grassMaskAt(world, hill.x, hill.z);
  assert.ok(onHill.density > 0.9, `expected lush hill grass, got ${onHill.density}`);
  assert.ok(onHill.height > hill.height * 0.8, `expected hillside height near ${hill.height}, got ${onHill.height}`);
});

test('moundSurfaceHeight stays zero outside each mound footprint and peaks smoothly inside', () => {
  const mound = MALIBU.mounds[0];
  assert.ok(mound);
  assert.equal(moundSurfaceHeight(mound, mound.x + mound.rx + 1, mound.z), 0);
  assert.equal(moundSurfaceHeight(mound, mound.x, mound.z + mound.rz + 1), 0);
  const peak = moundSurfaceHeight(mound, mound.x, mound.z);
  assert.ok(peak > mound.height * 0.9 && peak <= mound.height);
  assert.equal(hillsHeightAt(MALIBU.mounds, mound.x, mound.z), peak);
});

test('bakeGrassField packs half-float dimensions cleanly across Malibu bounds', () => {
  const field = bakeGrassField(world);
  assert.equal(field.width, LUSH_GRASS.fieldWidth);
  assert.equal(field.height, LUSH_GRASS.fieldHeight);
  assert.equal(field.halfData.length, LUSH_GRASS.fieldWidth * LUSH_GRASS.fieldHeight * 4);
  assert.equal(field.minX, MALIBU.bounds.minX);
  assert.equal(field.spanX, MALIBU.bounds.maxX - MALIBU.bounds.minX);
});
