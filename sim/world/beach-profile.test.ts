import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beachRelief, duneScrubPosition } from './beach-profile.ts';
import { MALIBU } from './malibu.ts';
import { beachHeightAt, buildWorld, groundHeight, shoreAt } from './world.ts';

test('dry sand has gradual relief and feathers out at the road and wash', () => {
  const roadside = 529, shoreline = 575;
  assert.equal(beachRelief(151, roadside, roadside, shoreline), 0);
  assert.equal(beachRelief(151, shoreline - 5, roadside, shoreline), 0);
  const samples = [539, 542, 545, 548, 551, 554].map((z) => beachRelief(151, z, roadside, shoreline));
  assert.ok(Math.max(...samples) > 0.13);
  assert.ok(Math.max(...samples) - Math.min(...samples) > 0.06);
  assert.ok(samples.every((height) => height >= 0 && height < 0.5));
});

test('Malibu uses its dry-sand elevation for driving and keeps scrub on the upper beach', () => {
  const world = buildWorld(MALIBU);
  const x = 149, z = 544;
  const grade = beachHeightAt(world, x, z);
  assert.ok(grade > 0 && grade < 0.5);
  assert.equal(groundHeight(world, x, z), grade);
  assert.equal(groundHeight(world, x, 520), 0);
  const shore = shoreAt(MALIBU, x);
  const a = duneScrubPosition(x, shore, 529, 0), b = duneScrubPosition(x, shore, 529, 1);
  assert.ok(a.z > 529 && b.z < shore - 8 && b.z > a.z);
});
