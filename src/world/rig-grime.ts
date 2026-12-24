import * as THREE from 'three';
import { seededRandom, type Random } from './random.ts';

export const RIG_GRIME = {
  size: 256,
  seed: 4711,
  clouds: { across: 4, down: 5, octaves: 5, keep: 0.56 },
  streaks: { across: 40, down: 3, octaves: 3, keep: 0.6 },
  waves: { across: 3, down: 4, octaves: 2, keep: 0.35, slope: 26 },
  anisotropy: 4,
} as const;

interface Field {
  readonly across: number;
  readonly down: number;
  readonly octaves: number;
  readonly keep: number;
}

export function tiledNoise(random: Random, size: number, { across, down, octaves, keep }: Field): Float32Array {
  const out = new Float32Array(size * size);
  let share = 1;
  for (let octave = 0; octave < octaves; octave++) {
    const wide = across * 2 ** octave, high = down * 2 ** octave, dice = Float32Array.from({ length: wide * high }, random);
    for (let y = 0; y < size; y++) {
      const down = y / size * high, row = Math.floor(down), v = down - row, up = v * v * (3 - 2 * v), here = row % high * wide, under = (row + 1) % high * wide;
      for (let x = 0; x < size; x++) {
        const along = x / size * wide, column = Math.floor(along), u = along - column, over = u * u * (3 - 2 * u), left = column % wide, right = (column + 1) % wide;
        const top = (dice[here + left] ?? 0) * (1 - over) + (dice[here + right] ?? 0) * over, foot = (dice[under + left] ?? 0) * (1 - over) + (dice[under + right] ?? 0) * over;
        out[y * size + x] = (out[y * size + x] ?? 0) + (top * (1 - up) + foot * up) * share;
      }
    }
    share *= keep;
  }
  const low = out.reduce((least, value) => Math.min(least, value), Infinity), high = out.reduce((most, value) => Math.max(most, value), -Infinity), span = Math.max(high - low, 1e-6);
  return out.map((value) => (value - low) / span);
}

const byte = (share: number): number => Math.round(Math.min(1, Math.max(0, share)) * 255);

export function grimeSheet(): Uint8Array<ArrayBuffer> {
  const { size, seed, clouds, streaks, waves } = RIG_GRIME, random = seededRandom(seed), data = new Uint8Array(size * size * 4);
  const cloudy = tiledNoise(random, size, clouds), streaky = tiledNoise(random, size, streaks), wavy = tiledNoise(random, size, waves);
  const high = (x: number, y: number): number => wavy[(y + size) % size * size + (x + size) % size] ?? 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = y * size + x;
    data.set([byte(cloudy[at] ?? 0), byte(streaky[at] ?? 0), byte(0.5 + (high(x + 1, y) - high(x - 1, y)) * waves.slope / 2), byte(0.5 + (high(x, y + 1) - high(x, y - 1)) * waves.slope / 2)], at * 4);
  }
  return data;
}

let sheet: THREE.DataTexture | null = null;

export function grimeTexture(): THREE.DataTexture {
  if (sheet) return sheet;
  sheet = new THREE.DataTexture(grimeSheet(), RIG_GRIME.size, RIG_GRIME.size);
  sheet.wrapS = sheet.wrapT = THREE.RepeatWrapping;
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.magFilter = THREE.LinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = RIG_GRIME.anisotropy;
  sheet.needsUpdate = true;
  return sheet;
}
