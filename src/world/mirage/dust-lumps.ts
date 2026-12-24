import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { between, seededRandom } from '../random.ts';

export const DUST_LUMPS = {
  seed: 9303,
  size: 256,
  layers: [{ cells: 5, share: 0.56 }, { cells: 11, share: 0.3 }, { cells: 25, share: 0.14 }],
  reach: [0.62, 1.15],
  squash: [0.7, 1.35],
  tall: [0.6, 1],
  slope: 3.25,
} as const;

export function lumpHeights(): Float32Array {
  const { seed, size, layers, reach, squash, tall } = DUST_LUMPS, random = seededRandom(seed), heights = new Float32Array(size * size), wrap = size - 1;
  for (const { cells, share } of layers) {
    const layer = new Float32Array(size * size), wide = size / cells;
    for (let lump = 0; lump < cells * cells; lump++) {
      const x = (lump % cells + random()) * wide, y = (Math.floor(lump / cells) + random()) * wide, flat = between(random, ...squash), across = between(random, ...reach) * wide * flat, along = between(random, ...reach) * wide / flat, high = between(random, ...tall);
      for (let j = Math.ceil(y - along); j <= y + along; j++) {
        const row = (j & wrap) * size, left = 1 - ((j - y) / along) ** 2;
        for (let i = Math.ceil(x - across); i <= x + across; i++) {
          const at = row + (i & wrap), height = high * (left - ((i - x) / across) ** 2);
          if (height > (layer[at] ?? 0)) layer[at] = height;
        }
      }
    }
    for (let at = 0; at < heights.length; at++) heights[at] = (heights[at] ?? 0) + share * (layer[at] ?? 0);
  }
  return heights;
}

export function lumpPixels(heights: Float32Array): Uint8Array {
  const { size, slope } = DUST_LUMPS, wrap = size - 1, pixels = new Uint8Array(size * size * 4), high = (i: number, j: number): number => heights[(j & wrap) * size + (i & wrap)] ?? 0, byte = (value: number): number => Math.round(clamp(value, 0, 1) * 255);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) pixels.set([byte(high(i, j)), byte(0.5 - (high(i + 1, j) - high(i - 1, j)) * slope), byte(0.5 + (high(i, j + 1) - high(i, j - 1)) * slope), 255], (j * size + i) * 4);
  return pixels;
}

let lumps: THREE.DataTexture | null = null;

export function dustLumps(): THREE.DataTexture {
  if (lumps) return lumps;
  const { size } = DUST_LUMPS;
  lumps = new THREE.DataTexture(lumpPixels(lumpHeights()), size, size, THREE.RGBAFormat);
  lumps.name = 'dust lumps';
  lumps.wrapS = lumps.wrapT = THREE.RepeatWrapping;
  lumps.magFilter = THREE.LinearFilter;
  lumps.minFilter = THREE.LinearMipmapLinearFilter;
  lumps.generateMipmaps = true;
  lumps.needsUpdate = true;
  return lumps;
}
