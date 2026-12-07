import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildDistantRanges, curvatureShade, DISTANT_RANGES, distantRangeGeometry, landShare, RANGE_HAZE, rangeHeight } from './distant-ranges.ts';

const NORTH = -Math.PI / 2;
const SOUTH = Math.PI / 2;
const SAMPLES = 360;

test('ranges stand on the land side and sink out of sight over the sea', () => {
  assert.equal(landShare(NORTH), 1);
  assert.equal(landShare(SOUTH), 0);
  assert.equal(rangeHeight(SOUTH, 0.5), DISTANT_RANGES.baseDrop);
  let tallest = 0;
  for (let i = 0; i < SAMPLES; i++) tallest = Math.max(tallest, rangeHeight(NORTH + (i / SAMPLES - 0.5), 0.6));
  assert.ok(tallest > DISTANT_RANGES.frontHeight);
  assert.ok(tallest < DISTANT_RANGES.backHeight * DISTANT_RANGES.massif[1] * 1.7);
});

test('front and back rows tuck below the ground so no cliff edge shows', () => {
  for (let i = 0; i < SAMPLES; i++) {
    const angle = (i / SAMPLES) * Math.PI * 2;
    assert.ok(Math.abs(rangeHeight(angle, 0) - DISTANT_RANGES.baseDrop) < 1e-9);
    assert.ok(Math.abs(rangeHeight(angle, 1) - DISTANT_RANGES.baseDrop) < 1e-9);
  }
});

test('ridge crests vary along the skyline', () => {
  const heights = Array.from({ length: SAMPLES }, (_, i) => rangeHeight(NORTH + (i / SAMPLES - 0.5) * 2, 0.55));
  const mean = heights.reduce((sum, h) => sum + h, 0) / heights.length;
  const spread = Math.sqrt(heights.reduce((sum, h) => sum + (h - mean) ** 2, 0) / heights.length);
  assert.ok(spread > 10, `spread ${spread}`);
});

test('geometry faces up, skips the sea and carries shaded colours', () => {
  const geometry = distantRangeGeometry();
  const index = geometry.getIndex();
  const normals = geometry.getAttribute('normal');
  const positions = geometry.getAttribute('position');
  assert.ok(index && normals && positions && geometry.getAttribute('color'));
  const fullRing = DISTANT_RANGES.segments * DISTANT_RANGES.rows * 6;
  assert.ok(index.count < fullRing && index.count > fullRing / 3);
  let upward = 0, counted = 0;
  for (let v = 0; v < normals.count; v++) {
    if (positions.getY(v) <= DISTANT_RANGES.baseDrop + 1) continue;
    counted++;
    if (normals.getY(v) > 0) upward++;
  }
  assert.ok(upward / counted > 0.98);
  const flat = new Float32Array((DISTANT_RANGES.segments + 1) * (DISTANT_RANGES.rows + 1) * 3);
  assert.equal(curvatureShade(flat, DISTANT_RANGES.segments + 3), 1);
});

test('haze replaces the fog chunk and follows the camera', () => {
  assert.match(RANGE_HAZE, /fogDensity/);
  assert.match(RANGE_HAZE, /mix\(gl_FragColor\.rgb, fogColor, rangeHaze\)/);
  const ranges = buildDistantRanges();
  ranges.update(120, -340);
  assert.deepEqual(ranges.group.position.toArray(), new THREE.Vector3(120, 0, -340).toArray());
});
