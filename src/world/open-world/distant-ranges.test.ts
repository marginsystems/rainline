import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backdropHeight, buildDistantRanges, DISTANT_RANGES, distantRangeGeometry, elevationAt, RANGE_HAZE } from './distant-ranges.ts';
import { ELEVATION } from './malibu-elevation-data.ts';

test('surveyed heights contain a mountain ridge and low coastal ground', () => {
  const heights = Array.from({ length: ELEVATION.columns * ELEVATION.rows }, (_, i) => elevationAt(i % ELEVATION.columns, Math.floor(i / ELEVATION.columns)));
  assert.ok(Math.max(...heights) >= 800);
  assert.ok(Math.min(...heights) < 20);
  assert.ok(heights.every(Number.isFinite));
});

test('the mountain backdrop stays below the playable blocks and the sea', () => {
  const { belowGrade } = DISTANT_RANGES;
  assert.equal(backdropHeight(0, 0, 500), belowGrade);
  assert.equal(backdropHeight(2200, 680, 450), belowGrade);
  assert.ok(backdropHeight(0, -1200, 430) > 200);
});

test('the fixed surveyed mesh faces up and has distance-dependent haze and terrain colours', () => {
  const geometry = distantRangeGeometry();
  assert.equal(geometry.getAttribute('position').count, ELEVATION.columns * ELEVATION.rows);
  assert.equal(geometry.getAttribute('color').count, ELEVATION.columns * ELEVATION.rows);
  assert.ok(geometry.getAttribute('normal').getY(ELEVATION.columns + 3) > 0);
  assert.deepEqual(buildDistantRanges().position.toArray(), [0, 0, 0]);
  assert.match(RANGE_HAZE, /fogDensity \* vFogDepth/);
});
