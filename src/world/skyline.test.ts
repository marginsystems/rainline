import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTrack, MIDNIGHT_LOOP, locate } from '../../sim/track.ts';
import { metresPerPixel, NATIVE_HEIGHT_PIXELS } from '../render/pixel-footprint.ts';
import { planSkyline, SKYLINE, TOWER_FACADES, towerFacadeStyle } from './skyline.ts';

const track = buildTrack(MIDNIGHT_LOOP);
const plan = planSkyline(track);

test('the skyline rings the circuit without a tower standing on it', () => {
  assert.ok(plan.boxes.length > SKYLINE.towers);
  for (const box of plan.boxes) assert.ok(Math.abs(locate(track, box.x, box.z, null).lateral) >= SKYLINE.trackClearance);
});

test('towers step back as they rise, and each stack sits on the tier below', () => {
  const stacked = plan.boxes.filter((box) => box.base > 0);
  assert.ok(stacked.length > SKYLINE.towers * 0.5, `${stacked.length} setback tiers`);
  for (const upper of stacked) {
    const below = plan.boxes.find((box) => box.x === upper.x && box.z === upper.z && Math.abs(box.base + box.height - upper.base) < 1e-6);
    assert.ok(below && below.width > upper.width && below.depth > upper.depth);
  }
});

test('the skyline uses distinct window formats that remain consistent across setback tiers', () => {
  const groups = TOWER_FACADES.map(() => 0);
  const stylesByTower = new Map<string, number>();
  for (const box of plan.boxes) {
    const style = towerFacadeStyle(box.x, box.z);
    const key = box.x + ':' + box.z;
    if (stylesByTower.has(key)) assert.equal(style, stylesByTower.get(key));
    else {
      stylesByTower.set(key, style);
      groups[style] = (groups[style] ?? 0) + 1;
    }
  }
  assert.ok(groups.every((count) => count > 20), groups.join(','));
  assert.equal(new Set(TOWER_FACADES.map(({ module, opening }) => [module, opening].flat().join(','))).size, TOWER_FACADES.length);
});

test('spires, beacons and crown bands stay at least a pixel wide from the far side of the circuit', () => {
  const farthest = SKYLINE.outerRadius + 320;
  const pixel = metresPerPixel(farthest, 60, NATIVE_HEIGHT_PIXELS);
  assert.ok(SKYLINE.spireMetres >= pixel && SKYLINE.beaconMetres >= pixel, `one pixel is ${pixel.toFixed(2)} m`);
  assert.ok(SKYLINE.crownMetres >= pixel);
  for (const box of plan.boxes.filter((b) => b.crown.some((c) => c > 0))) assert.ok(box.height > SKYLINE.crownMetres * 2, `a ${box.height.toFixed(1)} m tier is all crown`);
});

test('billboards hang on near towers and face the circuit', () => {
  assert.equal(plan.billboards.length, SKYLINE.billboards);
  for (const billboard of plan.billboards) {
    const toCentre = Math.atan2(SKYLINE.centre[0] - billboard.x, SKYLINE.centre[1] - billboard.z);
    assert.ok(Math.abs(Math.atan2(Math.sin(toCentre - billboard.yaw), Math.cos(toCentre - billboard.yaw))) < 0.2);
  }
});

test('street buildings fit behind the barriers and leave space for trees between them', () => {
  assert.ok(plan.streetBlocks.length >= 12 && plan.streetBlocks.length <= SKYLINE.maxStreetBlocks);
  plan.streetBlocks.forEach((building, index) => {
    const radius = Math.hypot(building.width, building.depth) / 2;
    assert.ok(Math.abs(locate(track, building.x, building.z, null).lateral) >= track.wallOffset + radius);
    for (const other of plan.streetBlocks.slice(index + 1)) {
      assert.ok(Math.hypot(building.x - other.x, building.z - other.z) >= radius + Math.hypot(other.width, other.depth) / 2 + SKYLINE.streetPadding);
    }
  });
});
