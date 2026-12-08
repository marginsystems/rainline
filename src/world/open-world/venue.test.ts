import assert from 'node:assert/strict';
import test from 'node:test';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { buildWorld } from '../../../sim/world/world.ts';
import { backdropHills, HILL_OAKS, hillOakSpots, lampClearsCrossings, OPEN_WORLD_LOOK, railRuns, rampGuideStrips } from './venue.ts';
import { STREET_TREES } from './town-trees.ts';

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

test('hill trees become a stable mix of both scanned oaks with broad crowns', () => {
  const spots = Array.from({ length: 60 }, (_, index) => ({ x: index * 10, y: 4, z: -300, size: 0.8 + (index % 5) * 0.15 }));
  const oaks = hillOakSpots(spots, 17);
  assert.deepEqual(oaks, hillOakSpots(spots, 17));
  assert.ok(oaks.some((oak) => oak.kind === 'broadleaf-compact') && oaks.some((oak) => oak.kind === 'broadleaf'));
  for (const [index, oak] of oaks.entries()) {
    const spot = spots[index];
    assert.ok(spot && oak.x === spot.x && oak.y === spot.y && oak.z === spot.z && oak.size === spot.size);
    assert.ok(Math.abs((oak.canopyRadius ?? 0) - spot.size * STREET_TREES.sizeToHeight * HILL_OAKS.canopyShare) < 1e-9);
  }
});

test('hill oaks are tinted a warm olive that varies tree to tree', () => {
  const spots = Array.from({ length: 60 }, (_, index) => ({ x: index * 10, y: 4, z: -300, size: 1 }));
  const tints = hillOakSpots(spots, 17).map((oak) => oak.tint);
  const distinct = new Set(tints.map((tint) => tint?.join(',')));
  assert.ok(distinct.size > 30);
  for (const tint of tints) {
    assert.ok(tint);
    const [red, green, blue] = tint;
    assert.ok(blue < red && red < green && green <= HILL_OAKS.tint[1][1]);
  }
});
