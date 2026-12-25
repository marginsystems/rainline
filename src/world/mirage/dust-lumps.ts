import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { seededRandom, type Random } from '../random.ts';

export const DUST_LUMPS = {
  seed: 9303,
  size: 256,
  stream: { layers: [{ cells: 3, share: 0.7 }, { cells: 6, share: 0.3 }], reach: 3.4, steps: 3 },
  body: [{ cells: 4, share: 0.54 }, { cells: 9, share: 0.27 }, { cells: 21, share: 0.13 }, { cells: 45, share: 0.06 }],
  threads: [{ cells: 6, share: 0.6 }, { cells: 13, share: 0.4 }],
  range: [0.01, 0.99],
  every: 13,
  soften: 6,
  slope: 5,
} as const;

interface Layer {
  readonly cells: number;
  readonly share: number;
}

export interface Wisps {
  readonly heights: Float32Array;
  readonly threads: Float32Array;
}

const rounded = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

type Slopes = readonly [lean: number, stand: number, leanNext: number, standNext: number];

function across(sum: Float32Array, at: number, until: number, step: number, from: number, [lean, stand, leanNext, standNext]: Slopes, share: number, ridged: boolean): void {
  for (let i = at, x = from; i < until; i++, x += step) {
    const first = lean * x + stand, value = first + (leanNext * (x - 1) + standNext - first) * rounded(x);
    sum[i] = (sum[i] ?? 0) + (ridged && value > 0 ? -value : value) * share;
  }
}

export function turbulence(random: Random, layers: readonly Layer[], ridged = false): Float32Array {
  const { size } = DUST_LUMPS, sum = new Float32Array(size * size);
  for (const { cells, share } of layers) {
    const turns = Array.from({ length: cells * cells }, () => random() * Math.PI * 2), step = cells / size;
    for (let j = 0; j < size; j++) {
      const row = Math.floor(j * step), fy = j * step - row, low = row * cells, high = ((row + 1) % cells) * cells, v = rounded(fy);
      const slopes = Array.from({ length: cells }, (_, cell): readonly [number, number] => {
        const under = turns[low + cell] ?? 0, over = turns[high + cell] ?? 0;
        return [Math.cos(under) * (1 - v) + Math.cos(over) * v, Math.sin(under) * fy * (1 - v) + Math.sin(over) * (fy - 1) * v];
      });
      for (let cell = 0; cell < cells; cell++) {
        const first = Math.ceil(cell / step), [lean, stand] = slopes[cell] ?? [0, 0], [leanNext, standNext] = slopes[(cell + 1) % cells] ?? [0, 0];
        across(sum, j * size + first, j * size + Math.min(Math.ceil((cell + 1) / step), size), step, first * step - cell, [lean, stand, leanNext, standNext], share, ridged);
      }
    }
  }
  return sum;
}

function carry(fields: readonly [Float32Array, Float32Array], into: readonly [Float32Array, Float32Array], stream: Float32Array, i: number, j: number): void {
  const { size, stream: { reach, steps } } = DUST_LUMPS, wrap = size - 1, strength = reach * size / steps / 2;
  let x = i, y = j;
  for (let step = 0; step < steps; step++) {
    const at = Math.round(x) & wrap, line = Math.round(y) & wrap, row = line * size;
    x += ((stream[((line + 1) & wrap) * size + at] ?? 0) - (stream[((line - 1) & wrap) * size + at] ?? 0)) * strength;
    y += ((stream[row + ((at - 1) & wrap)] ?? 0) - (stream[row + ((at + 1) & wrap)] ?? 0)) * strength;
  }
  const left = Math.floor(x), top = Math.floor(y), fx = x - left, fy = y - top, row = (top & wrap) * size, next = ((top + 1) & wrap) * size, a = left & wrap, b = (left + 1) & wrap;
  for (const nth of [0, 1] as const) {
    const field = fields[nth], upper = (field[row + a] ?? 0) * (1 - fx) + (field[row + b] ?? 0) * fx;
    into[nth][j * size + i] = upper * (1 - fy) + ((field[next + a] ?? 0) * (1 - fx) + (field[next + b] ?? 0) * fx) * fy;
  }
}

function carried(first: Float32Array, second: Float32Array, stream: Float32Array): readonly [Float32Array, Float32Array] {
  const { size } = DUST_LUMPS, fields = [first, second] as const, into = [new Float32Array(size * size), new Float32Array(size * size)] as const;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) carry(fields, into, stream, i, j);
  return into;
}

function spreadOut(field: Float32Array): Float32Array {
  const { range: [from, to], every } = DUST_LUMPS, some = Float32Array.from({ length: Math.floor(field.length / every) }, (_, i) => field[i * every] ?? 0).sort(), at = (share: number): number => some[Math.floor(share * (some.length - 1))] ?? 0, low = at(from), high = at(to);
  return field.map((value) => smoothstep(low, high, value));
}

export function wispFields(): Wisps {
  const { seed, stream, body, threads } = DUST_LUMPS, random = seededRandom(seed), flow = turbulence(random, stream.layers), [heights, fine] = carried(turbulence(random, body), turbulence(random, threads, true), flow);
  return { heights: spreadOut(heights), threads: spreadOut(fine) };
}

function softened(field: Float32Array): Float32Array {
  const { size, soften } = DUST_LUMPS, wrap = size - 1, all = soften * 2 + 1;
  let from = field;
  for (const [line, along] of [[size, 1], [1, size]] as const) {
    const into = new Float32Array(field.length);
    for (let row = 0; row < size; row++) {
      let sum = 0;
      for (let k = -soften; k <= soften; k++) sum += from[row * line + (k & wrap) * along] ?? 0;
      for (let k = 0; k < size; k++) {
        into[row * line + k * along] = sum / all;
        sum += (from[row * line + ((k + soften + 1) & wrap) * along] ?? 0) - (from[row * line + ((k - soften) & wrap) * along] ?? 0);
      }
    }
    from = into;
  }
  return from;
}

const byte = (value: number): number => Math.round(clamp(value, 0, 1) * 255);

export function wispPixels({ heights, threads }: Wisps): Uint8Array {
  const { size, slope } = DUST_LUMPS, wrap = size - 1, pixels = new Uint8Array(size * size * 4), soft = softened(heights);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const at = j * size + i, right = (soft[j * size + ((i + 1) & wrap)] ?? 0) - (soft[j * size + ((i - 1) & wrap)] ?? 0), down = (soft[((j + 1) & wrap) * size + i] ?? 0) - (soft[((j - 1) & wrap) * size + i] ?? 0);
    pixels[at * 4] = byte(heights[at] ?? 0);
    pixels[at * 4 + 1] = byte(0.5 - right * slope);
    pixels[at * 4 + 2] = byte(0.5 + down * slope);
    pixels[at * 4 + 3] = byte(threads[at] ?? 0);
  }
  return pixels;
}

let wisps: THREE.DataTexture | null = null;

export function dustLumps(): THREE.DataTexture {
  if (wisps) return wisps;
  const { size } = DUST_LUMPS;
  wisps = new THREE.DataTexture(wispPixels(wispFields()), size, size, THREE.RGBAFormat);
  wisps.name = 'dust wisps';
  wisps.wrapS = wisps.wrapT = THREE.RepeatWrapping;
  wisps.magFilter = THREE.LinearFilter;
  wisps.minFilter = THREE.LinearMipmapLinearFilter;
  wisps.generateMipmaps = true;
  wisps.needsUpdate = true;
  return wisps;
}
