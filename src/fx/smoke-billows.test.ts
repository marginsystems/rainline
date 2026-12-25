import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { billowFields, billowPixels, SMOKE_BILLOWS, smokeBillows } from './smoke-billows.ts';

const { size, shares } = SMOKE_BILLOWS, wrap = size - 1, billows = billowFields(), { heights, swells } = billows, pixels = billowPixels(billows);
const high = (field: Float32Array, i: number, j: number): number => field[(j & wrap) * size + (i & wrap)] ?? Number.NaN;

test('the billows repeat without a seam', () => {
  for (const field of [heights, swells]) {
    let inside = 0, seam = 0;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const step = Math.max(Math.abs(high(field, i + 1, j) - high(field, i, j)), Math.abs(high(field, i, j + 1) - high(field, i, j)));
      if (i === wrap || j === wrap) seam = Math.max(seam, step);
      else inside = Math.max(inside, step);
    }
    assert.ok(Number.isInteger(Math.log2(size)) && seam <= inside * 1.1 && inside < 0.3, `${seam} ${inside}`);
  }
});

test('billows fill the range, and their sides lean every way alike', () => {
  assert.ok(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1) < 1e-9 && shares.every((share, nth) => nth === 0 || share < (shares[nth - 1] ?? 0)));
  const sorted = [...heights].sort((a, b) => a - b), at = (share: number): number => sorted[Math.floor(share * (sorted.length - 1))] ?? Number.NaN;
  assert.ok(at(0) >= 0 && at(1) <= 1 && at(0.02) < 0.45 && at(0.5) > 0.5 && at(0.5) < 0.85 && at(0.98) > 0.88, `${at(0.02)} ${at(0.5)} ${at(0.98)}`);
  for (const part of [1, 2]) {
    let sum = 0, edge = 0;
    for (let from = part; from < pixels.length; from += 4) {
      const value = pixels[from] ?? 0;
      sum += value;
      if (value === 0 || value === 255) edge++;
    }
    assert.ok(Math.abs(sum / (size * size) - 127.5) < 1.5 && edge < size * size * 0.01, `${part}: ${sum / (size * size)} ${edge}`);
  }
});

test('a billow is a round head beside a sharp crease, like a cauliflower: the ground bends hard in the valleys and gently on the tops', () => {
  let tops = 0, valleys = 0, sharpest = 0, roundest = 0;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const bend = high(swells, i + 1, j) + high(swells, i - 1, j) + high(swells, i, j + 1) + high(swells, i, j - 1) - 4 * high(swells, i, j);
    if (bend > 0) valleys++;
    else tops++;
    sharpest = Math.max(sharpest, bend);
    roundest = Math.max(roundest, -bend);
  }
  assert.ok(tops > valleys * 8 && sharpest > roundest * 3, `${tops} ${valleys} ${sharpest} ${roundest}`);
});

test('a billow is lit on the side that faces the light', () => {
  const lean = [0, 0];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const at = (j * size + i) * 4;
    lean[0] = (lean[0] ?? 0) - (high(heights, i + 1, j) - high(heights, i, j)) * ((pixels[at + 1] ?? 0) - 127.5);
    lean[1] = (lean[1] ?? 0) + (high(heights, i, j + 1) - high(heights, i, j)) * ((pixels[at + 2] ?? 0) - 127.5);
  }
  assert.ok(lean.every((sum) => sum > 0), 'a side that falls to the right is lit from the right, the picture runs down and light comes from above');
});

test('the picture is made once and gets softer far away', () => {
  const texture = smokeBillows();
  assert.equal(smokeBillows(), texture);
  assert.ok(texture.generateMipmaps && texture.minFilter === THREE.LinearMipmapLinearFilter && texture.wrapS === THREE.RepeatWrapping && texture.wrapT === THREE.RepeatWrapping);
});
