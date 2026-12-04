import assert from 'node:assert/strict';
import test from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { backdropHills, lampClearsCrossings, OPEN_WORLD_LOOK, railRuns, rampGuideStrips } from './venue.ts';

const world = buildWorld(MALIBU);
const { minX, maxX, minZ } = MALIBU.bounds;

test('backdrop hills ring the map without reaching into the drivable area', () => {
  const hills = backdropHills(world);
  assert.ok(hills.length > 10);
  for (const hill of hills) {
    const inside = hill.x + hill.rx > minX && hill.x - hill.rx < maxX && hill.z + hill.rz > minZ;
    assert.ok(!inside, JSON.stringify(hill));
  }
});

test('guard rails run along the land edges of the map', () => {
  const runs = railRuns(world);
  assert.equal(runs.length, 3);
  for (const [ax, az, bx, bz] of runs) {
    assert.ok(ax === bx ? ax === minX || ax === maxX : az === minZ && bz === minZ);
    assert.ok(Math.max(az, bz) < MALIBU.shoreZ);
  }
});

test('stunt ramps get left, right, and lip guide strips rising to launch height', () => {
  const strips = rampGuideStrips(world);
  assert.equal(strips.length, world.ramps.length * 3);
  for (const ramp of world.ramps) {
    const mine = strips.filter((strip) => strip.rampId === ramp.id);
    assert.equal(mine.length, 3);
    const left = mine.find((strip) => strip.kind === 'left');
    const right = mine.find((strip) => strip.kind === 'right');
    const lip = mine.find((strip) => strip.kind === 'lip');
    assert.ok(left && right && lip);
    assert.ok(Math.abs(left.corners[0][1] - OPEN_WORLD_LOOK.rampGuideLift) < 1e-6);
    assert.ok(Math.abs(left.corners[2][1] - (ramp.height + OPEN_WORLD_LOOK.rampGuideLift)) < 1e-6);
    assert.ok(Math.abs(right.corners[2][1] - (ramp.height + OPEN_WORLD_LOOK.rampGuideLift)) < 1e-6);
    assert.ok(lip.corners[0][1] > ramp.height * 0.5);
    assert.ok(Math.abs(lip.corners[2][1] - (ramp.height + OPEN_WORLD_LOOK.rampGuideLift)) < 1e-6);
  }
});

test('street lamps stay clear of road crossings and gantry signs on open and closed roads', () => {
  assert.equal(lampClearsCrossings(400, false, 100, [115], OPEN_WORLD_LOOK.lampCrossingClearance), false);
  assert.equal(lampClearsCrossings(400, false, 100, [130], OPEN_WORLD_LOOK.lampCrossingClearance), true);
  assert.equal(lampClearsCrossings(400, true, 392, [8], OPEN_WORLD_LOOK.lampCrossingClearance), false);
  assert.equal(lampClearsCrossings(400, false, 392, [8], OPEN_WORLD_LOOK.lampCrossingClearance), true);
});
