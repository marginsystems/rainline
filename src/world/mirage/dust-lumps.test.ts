import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { seededRandom } from '../random.ts';
import { DUST_LUMPS, dustLumps, turbulence, wispFields, wispPixels } from './dust-lumps.ts';

const { size } = DUST_LUMPS, wisps = wispFields(), { heights, threads } = wisps, pixels = wispPixels(wisps);

test('the wisps repeat without a seam', () => {
  for (const field of [heights, threads]) {
    const high = (i: number, j: number): number => field[(j % size) * size + (i % size)] ?? Number.NaN;
    let inside = 0, seam = 0;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const step = Math.max(Math.abs(high(i + 1, j) - high(i, j)), Math.abs(high(i, j + 1) - high(i, j)));
      if (i === size - 1 || j === size - 1) seam = Math.max(seam, step);
      else inside = Math.max(inside, step);
    }
    assert.ok(Number.isInteger(Math.log2(size)) && seam <= inside * 1.1 && inside < 0.3, `${seam} ${inside}`);
  }
});

test('density and threads fill the range, and slopes lean every way alike', () => {
  const { stream, body, threads: fine } = DUST_LUMPS;
  for (const layers of [stream.layers, body, fine]) assert.ok(Math.abs(layers.reduce((sum, { share }) => sum + share, 0) - 1) < 1e-9);
  for (const field of [heights, threads]) {
    const sorted = [...field].sort((a, b) => a - b), at = (share: number): number => sorted[Math.floor(share * (sorted.length - 1))] ?? Number.NaN;
    assert.ok(at(0) >= 0 && at(1) <= 1 && at(0.05) < 0.2 && at(0.95) > 0.9 && at(0.5) > 0.4 && at(0.5) < 0.8, `${at(0.05)} ${at(0.5)} ${at(0.95)}`);
  }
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

test('a wisp is lit on the side that faces the light', () => {
  const lean = [0, 0];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const at = j * size + i, right = (heights[j * size + ((i + 1) % size)] ?? 0) - (heights[at] ?? 0), down = (heights[((j + 1) % size) * size + i] ?? 0) - (heights[at] ?? 0);
    lean[0] = (lean[0] ?? 0) - right * ((pixels[at * 4 + 1] ?? 0) - 127.5);
    lean[1] = (lean[1] ?? 0) + down * ((pixels[at * 4 + 2] ?? 0) - 127.5);
  }
  assert.ok(lean.every((sum) => sum > 0), 'a side that falls to the right is lit from the right, the picture runs down and light comes from above');
});

test('the threads are bright lines and not lumps, so torn smoke shows strands', () => {
  const ridged = turbulence(seededRandom(1), DUST_LUMPS.threads, true), plain = turbulence(seededRandom(1), DUST_LUMPS.threads);
  assert.ok(ridged.every((value) => value <= 0) && plain.some((value) => value > 0.1) && plain.some((value) => value < -0.1));
});

test('the picture is made once and gets softer far away', () => {
  const texture = dustLumps();
  assert.equal(dustLumps(), texture);
  assert.ok(texture.generateMipmaps && texture.minFilter === THREE.LinearMipmapLinearFilter && texture.wrapS === THREE.RepeatWrapping && texture.wrapT === THREE.RepeatWrapping);
});
