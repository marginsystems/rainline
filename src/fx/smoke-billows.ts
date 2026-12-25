import * as THREE from 'three';
import { between, seededRandom, type Random } from '../world/random.ts';

export const SMOKE_BILLOWS = {
  seed: 5127,
  size: 256,
  cells: 5,
  loose: 0.44,
  reach: [0.86, 1.24],
  top: [0.72, 1],
  round: 0.82,
  shares: [0.56, 0.3, 0.14],
  finer: [2, 4],
  offsets: [[37, 91], [113, 29]],
  range: [0.24, 0.86],
  slope: 5.5,
} as const;

export interface Billows {
  readonly heights: Float32Array;
  readonly swells: Float32Array;
}

interface Row {
  readonly line: number;
  readonly x: number;
  readonly half: number;
  readonly crest: number;
  readonly falls: number;
}

function heapRow(field: Float32Array, { line, x, half, crest, falls }: Row): void {
  const wrap = SMOKE_BILLOWS.size - 1, until = x + half;
  for (let i = Math.ceil(x - half); i <= until; i++) {
    const right = i - x, height = crest - right * right * falls, at = line + (i & wrap);
    if (height > (field[at] ?? 0)) field[at] = height;
  }
}

export function heaped(random: Random): Float32Array {
  const { size, cells, loose, reach, top, round } = SMOKE_BILLOWS, wrap = size - 1, step = size / cells, field = new Float32Array(size * size);
  for (let cell = 0; cell < cells * cells; cell++) {
    const x = (cell % cells + 0.5 + between(random, -loose, loose)) * step, y = (Math.floor(cell / cells) + 0.5 + between(random, -loose, loose)) * step, wide = between(random, ...reach) * step, high = between(random, ...top), falls = round / (wide * wide);
    for (let j = Math.ceil(y - wide); j <= y + wide; j++) {
      const down = j - y;
      heapRow(field, { line: (j & wrap) * size, x, half: Math.sqrt(Math.max(wide * wide - down * down, 0)), crest: high - down * down * falls, falls });
    }
  }
  return field;
}

function pileRow(heights: Float32Array, swells: Float32Array, j: number): void {
  const { size, shares: [big, middle, small], finer: [twice, more], offsets: [[ax, ay], [bx, by]], range: [low, high] } = SMOKE_BILLOWS, wrap = size - 1, scale = 1 / (high - low), line = j * size, across = (j * twice + ax) & wrap, finest = ((j * more + by) & wrap) * size;
  for (let i = 0; i < size; i++) {
    const height = (swells[line + i] ?? 0) * big + (swells[((i * twice + ay) & wrap) * size + across] ?? 0) * middle + (swells[finest + ((i * more + bx) & wrap)] ?? 0) * small;
    heights[line + i] = Math.min(Math.max((height - low) * scale, 0), 1);
  }
}

export function billowFields(): Billows {
  const { seed, size } = SMOKE_BILLOWS, swells = heaped(seededRandom(seed)), heights = new Float32Array(size * size);
  for (let j = 0; j < size; j++) pileRow(heights, swells, j);
  return { heights, swells };
}

export function billowPixels({ heights, swells }: Billows): Uint8ClampedArray {
  const { size, slope } = SMOKE_BILLOWS, wrap = size - 1, pixels = new Uint8ClampedArray(size * size * 4);
  for (let j = 0; j < size; j++) {
    const line = j * size, over = ((j - 1) & wrap) * size, under = ((j + 1) & wrap) * size;
    for (let i = 0; i < size; i++) {
      const at = line + i, into = at * 4;
      pixels[into] = (heights[at] ?? 0) * 255;
      pixels[into + 1] = (0.5 - ((heights[line + ((i + 1) & wrap)] ?? 0) - (heights[line + ((i - 1) & wrap)] ?? 0)) * slope) * 255;
      pixels[into + 2] = (0.5 + ((heights[under + i] ?? 0) - (heights[over + i] ?? 0)) * slope) * 255;
      pixels[into + 3] = (swells[at] ?? 0) * 255;
    }
  }
  return pixels;
}

let billows: THREE.DataTexture | null = null;

export function smokeBillows(): THREE.DataTexture {
  if (billows) return billows;
  const { size } = SMOKE_BILLOWS;
  billows = new THREE.DataTexture(new Uint8Array(billowPixels(billowFields()).buffer), size, size, THREE.RGBAFormat);
  billows.name = 'smoke billows';
  billows.wrapS = billows.wrapT = THREE.RepeatWrapping;
  billows.magFilter = THREE.LinearFilter;
  billows.minFilter = THREE.LinearMipmapLinearFilter;
  billows.generateMipmaps = true;
  billows.needsUpdate = true;
  return billows;
}
