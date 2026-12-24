import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { DUST_LUMPS, dustLumps, lumpHeights, lumpPixels } from './dust-lumps.ts';

const { size, layers } = DUST_LUMPS, heights = lumpHeights(), pixels = lumpPixels(heights), high = (i: number, j: number): number => heights[(j % size) * size + (i % size)] ?? Number.NaN;

test('the lumps repeat without a seam', () => {
  let inside = 0, seam = 0;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const step = Math.max(Math.abs(high(i + 1, j) - high(i, j)), Math.abs(high(i, j + 1) - high(i, j)));
    if (i === size - 1 || j === size - 1) seam = Math.max(seam, step);
    else inside = Math.max(inside, step);
  }
  assert.ok(Number.isInteger(Math.log2(size)) && seam <= inside * 1.1 && inside < 0.12, `${seam} ${inside}`);
});

test('heights fill the range and slopes lean every way alike', () => {
  const sorted = [...heights].sort((a, b) => a - b), at = (share: number): number => sorted[Math.floor(share * (sorted.length - 1))] ?? Number.NaN;
  assert.ok(Math.abs(layers.reduce((sum, { share }) => sum + share, 0) - 1) < 1e-9);
  assert.ok(at(0) >= 0 && at(1) <= 1 && at(0.05) < 0.35 && at(0.95) > 0.7, `${at(0.05)} ${at(0.95)}`);
  for (const part of [1, 2]) {
    let sum = 0, edge = 0;
    for (let at = part; at < pixels.length; at += 4) {
      const value = pixels[at] ?? 0;
      sum += value;
      if (value === 0 || value === 255) edge++;
    }
    assert.ok(Math.abs(sum / (size * size) - 127.5) < 1.5 && edge < size * size * 0.01, `${part}: ${sum / (size * size)} ${edge}`);
  }
});

test('a lump is lit on the side that faces the light', () => {
  let top = 0;
  for (let at = 0; at < heights.length; at++) if ((heights[at] ?? 0) > (heights[top] ?? 0)) top = at;
  const i = top % size, j = Math.floor(top / size), near = 5, slope = (x: number, y: number, part: number): number => (pixels[((y + size) % size * size + (x + size) % size) * 4 + part] ?? 0) - 127.5;
  assert.ok(slope(i + near, j, 1) > 0 && slope(i - near, j, 1) < 0, 'right and left');
  assert.ok(slope(i, j - near, 2) > 0 && slope(i, j + near, 2) < 0, 'the picture runs down, light comes from above');
});

test('the picture is made once and gets softer far away', () => {
  const texture = dustLumps();
  assert.equal(dustLumps(), texture);
  assert.ok(texture.generateMipmaps && texture.minFilter === THREE.LinearMipmapLinearFilter && texture.wrapS === THREE.RepeatWrapping && texture.wrapT === THREE.RepeatWrapping);
});
