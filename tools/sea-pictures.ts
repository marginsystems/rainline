import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { clamp, lerp, mod, smoothstep } from '../sim/math.ts';
import { seededRandom } from '../src/world/random.ts';

export const SEA_PICTURES = {
  size: 1024,
  bins: 8192,
  never: 99,
  webp: { nearLossless: true, quality: 40, effort: 6 },
  foam: {
    name: 'sea-foam',
    seed: 7741,
    swirl: { cells: [[4, 1], [9, 0.6], [21, 0.3]], steps: 4, reach: 0.0075 },
    holes: [
      { cells: [8, 8], late: [0.1, 0.42], pace: 0.6 },
      { cells: [18, 18], late: [0.06, 0.52], pace: 0.6 },
      { cells: [39, 39], late: [0.14, 0.72], pace: 0.62 },
      { cells: [84, 84], late: [0.3, 1], pace: 0.7 },
    ],
    holds: [[4, 4, 0.24], [30, 4, 0.18], [150, 2, 0.06]],
    relief: { cover: 0.85, lumps: [[8, 1], [19, 0.62], [45, 0.36], [110, 0.2]], range: 3.4 },
  },
  spray: {
    name: 'sea-spray',
    seed: 1187,
    swirl: { cells: [[5, 1], [13, 0.5]], steps: 3, reach: 0.0045 },
    holes: [
      { cells: [15, 4], late: [0.04, 0.42], pace: 0.58 },
      { cells: [37, 9], late: [0.04, 0.54], pace: 0.56 },
      { cells: [82, 20], late: [0.14, 0.74], pace: 0.58 },
    ],
    holds: [[6, 4, 0.26], [100, 3, 0.2]],
    lit: { streaks: [54, 5, 4], grain: [60, 3], wet: 0.5, range: [0.08, 0.92] },
    mist: { cells: 4, layers: 6, fall: 0.6, range: [0.04, 0.96] },
  },
} as const;

type Cells = readonly (readonly [number, number])[];
type Plane = Float32Array;
type Span = readonly [number, number];

interface Holes {
  readonly cells: Span;
  readonly late: Span;
  readonly pace: number;
}

type Field = (u: number, v: number) => number;

export function wrappedNoise(seed: number, across: number, along: number): Field {
  const random = seededRandom(seed), values = Float32Array.from({ length: across * along }, () => random());
  const held = (column: number, row: number): number => values[mod(row, along) * across + mod(column, across)] ?? 0;
  return (u, v) => {
    const x = u * across, y = v * along, column = Math.floor(x), row = Math.floor(y), fx = smoothstep(0, 1, x - column), fy = smoothstep(0, 1, y - row);
    return lerp(lerp(held(column, row), held(column + 1, row), fx), lerp(held(column, row + 1), held(column + 1, row + 1), fx), fy);
  };
}

export function layered(seed: number, across: number, along: number, layers: number, fall: number): Field {
  const parts = Array.from({ length: layers }, (_, i) => ({ noise: wrappedNoise(seed + i * 17, across * 2 ** i, along * 2 ** i), weight: fall ** i })), total = parts.reduce((sum, { weight }) => sum + weight, 0);
  return (u, v) => parts.reduce((sum, { noise, weight }) => sum + noise(u, v) * weight, 0) / total;
}

const at = (plane: Plane, size: number, column: number, row: number): number => plane[mod(row, size) * size + mod(column, size)] ?? 0;

export function sampled(plane: Plane, size: number, u: number, v: number): number {
  const x = u * size - 0.5, y = v * size - 0.5, column = Math.floor(x), row = Math.floor(y), fx = x - column, fy = y - row;
  return lerp(lerp(at(plane, size, column, row), at(plane, size, column + 1, row), fx), lerp(at(plane, size, column, row + 1), at(plane, size, column + 1, row + 1), fx), fy);
}

const planeOf = (size: number, value: (u: number, v: number) => number): Plane => {
  const plane = new Float32Array(size * size);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) plane[row * size + column] = value((column + 0.5) / size, (row + 0.5) / size);
  return plane;
};

export function evened(plane: Plane): Plane {
  let low = Number.POSITIVE_INFINITY, high = Number.NEGATIVE_INFINITY;
  for (const value of plane) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  const { bins } = SEA_PICTURES, counts = new Float64Array(bins + 1), span = Math.max(high - low, 1e-9), binOf = (value: number): number => (value - low) / span * (bins - 1);
  for (const value of plane) {
    const bin = Math.floor(binOf(value)) + 1;
    counts[bin] = (counts[bin] ?? 0) + 1;
  }
  for (let i = 1; i <= bins; i++) counts[i] = (counts[i] ?? 0) + (counts[i - 1] ?? 0);
  return plane.map((value) => {
    const bin = binOf(value), i = Math.floor(bin);
    return lerp(counts[i] ?? 0, counts[Math.min(i + 1, bins)] ?? 0, bin - i) / plane.length;
  });
}

function swirled(seed: number, size: number, { cells, steps, reach }: { readonly cells: Cells; readonly steps: number; readonly reach: number }): readonly [Plane, Plane] {
  const layers = cells.map(([count, weight], i) => ({ field: layered(seed + i * 31, count, count, 2, 0.4), weight, count })), stream = planeOf(size, (u, v) => layers.reduce((sum, { field, weight, count }) => sum + field(u, v) * weight / count, 0));
  const across = new Float32Array(size * size), along = new Float32Array(size * size);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    across[row * size + column] = (at(stream, size, column, row + 1) - at(stream, size, column, row - 1)) * size / 2;
    along[row * size + column] = -(at(stream, size, column + 1, row) - at(stream, size, column - 1, row)) * size / 2;
  }
  const us = new Float32Array(size * size), vs = new Float32Array(size * size);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    let u = (column + 0.5) / size, v = (row + 0.5) / size;
    for (let i = 0; i < steps; i++) {
      const du = sampled(across, size, u, v), dv = sampled(along, size, u, v);
      u += du * reach;
      v += dv * reach;
    }
    us[row * size + column] = u;
    vs[row * size + column] = v;
  }
  return [us, vs];
}

export function openingOf(seed: number, { cells: [across, along], late: [from, to], pace }: Holes): Field {
  const random = seededRandom(seed), places = Float32Array.from({ length: across * along * 2 }, () => random()), late = Float32Array.from({ length: across * along }, () => lerp(from, to, random()));
  return (u, v) => {
    const x = u * across, y = v * along, column = Math.floor(x), row = Math.floor(y);
    let first: number = SEA_PICTURES.never;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const cell = mod(row + j, along) * across + mod(column + i, across), dx = column + i + (places[cell * 2] ?? 0) - x, dy = row + j + (places[cell * 2 + 1] ?? 0) - y;
      first = Math.min(first, (late[cell] ?? 0) + Math.sqrt(dx * dx + dy * dy) * pace);
    }
    return first;
  };
}

function lasting(seed: number, size: number, { swirl, holes, holds }: { readonly swirl: Parameters<typeof swirled>[2]; readonly holes: readonly Holes[]; readonly holds: readonly (readonly [number, number, number])[] }): Plane {
  const [us, vs] = swirled(seed, size, swirl), opens = holes.map((each, i) => openingOf(seed + 300 + i, each)), keeps = holds.map(([cells, layers, weight], i) => ({ field: layered(seed + 11 + i * 7, cells, cells, layers, 0.55), weight })), raw = new Float32Array(size * size);
  for (let i = 0; i < raw.length; i++) {
    const u = us[i] ?? 0, v = vs[i] ?? 0;
    raw[i] = opens.reduce((least, open) => Math.min(least, open(u, v)), SEA_PICTURES.never as number) + keeps.reduce((sum, { field, weight }) => sum + field(u, v) * weight, 0);
  }
  return evened(raw);
}

export function foamPlanes(size: number): { readonly cover: Plane; readonly height: Plane } {
  const { seed, relief, ...growth } = SEA_PICTURES.foam, cover = lasting(seed, size, growth), lumps = relief.lumps.map(([count, weight], i) => ({ field: layered(seed + 40 + i, count, count, 2, 0.5), weight }));
  return { cover, height: planeOf(size, (u, v) => lumps.reduce((sum, { field, weight }) => sum + Math.abs(field(u, v) * 2 - 1) * weight, 0) + relief.cover * Math.sqrt(sampled(cover, size, u, v))) };
}

export function slopesOf(height: Plane, size: number, range: number): readonly [Plane, Plane] {
  const across = new Float32Array(size * size), along = new Float32Array(size * size);
  let sum = 0;
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const i = row * size + column, x = at(height, size, column + 1, row) - at(height, size, column - 1, row), y = at(height, size, column, row + 1) - at(height, size, column, row - 1);
    across[i] = x;
    along[i] = y;
    sum += x * x + y * y;
  }
  const scale = 1 / (Math.sqrt(sum / (size * size * 2)) * range), held = (value: number): number => clamp(value * scale * 0.5 + 0.5, 0, 1);
  return [across.map(held), along.map(held)];
}

export function sprayPlanes(size: number): readonly [Plane, Plane, Plane] {
  const { seed, lit, mist, ...growth } = SEA_PICTURES.spray, tear = lasting(seed, size, growth);
  const streaks = layered(seed + 23, lit.streaks[0], lit.streaks[1], lit.streaks[2], 0.6), grain = layered(seed + 24, lit.grain[0], lit.grain[0], lit.grain[1], 0.6), billows = Array.from({ length: mist.layers }, (_, i) => ({ field: layered(seed + 60 + i, mist.cells * 2 ** i, mist.cells * 2 ** i, 1, 1), weight: mist.fall ** i }));
  const bright = planeOf(size, (u, v) => streaks(u, v) * 0.6 + grain(u, v) * 0.4 + sampled(tear, size, u, v) * lit.wet * 0.4), soft = planeOf(size, (u, v) => billows.reduce((sum, { field, weight }) => sum + field(u, v) * weight, 0));
  return [tear, evened(bright).map((value) => lerp(...lit.range, value)), evened(soft).map((value) => lerp(...mist.range, value))];
}

export function packed(planes: readonly Plane[], size: number): Uint8Array {
  const pixels = new Uint8Array(size * size * planes.length);
  planes.forEach((plane, channel) => plane.forEach((value, i) => { pixels[i * planes.length + channel] = Math.round(clamp(value, 0, 1) * 255); }));
  return pixels;
}

export async function drawSeaPictures(folder: string, size: number = SEA_PICTURES.size): Promise<readonly string[]> {
  const { foam, spray, webp } = SEA_PICTURES, { cover, height } = foamPlanes(size);
  const pictures = [{ name: foam.name, planes: [cover, ...slopesOf(height, size, foam.relief.range)] }, { name: spray.name, planes: sprayPlanes(size) }];
  mkdirSync(folder, { recursive: true });
  return Promise.all(pictures.map(async ({ name, planes }) => {
    const file = join(folder, `${name}.webp`);
    await sharp(packed(planes, size), { raw: { width: size, height: size, channels: 3 } }).webp(webp).toFile(file);
    return file;
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const file of await drawSeaPictures(process.argv[2] ?? 'public/textures')) console.log(file);
