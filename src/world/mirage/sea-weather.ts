import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { seededRandom } from '../random.ts';

type Range = readonly [number, number];

export interface Swirl {
  readonly seed: number;
  readonly waves: number;
  readonly reach: Range;
  readonly spread: number;
}

export const SEA_WEATHER = {
  size: 256,
  metres: 1240,
  broad: { seed: 4211, waves: 46, reach: [3, 22], spread: 0.95 },
  lines: { seed: 977, waves: 26, reach: [3, 12], spread: 0.6 },
  fine: { seed: 61, waves: 40, reach: [18, 60], spread: 1.4 },
  falloff: 9,
  held: 5,
  ruffled: { level: [-0.9, 0.9], torn: 0.22, least: 0.16 },
  slick: { wide: [0.04, 0.26], torn: 0.05, share: 0.9, force: 0.04 },
  shore: 96,
} as const;

export function swirls({ seed, waves, reach: [least, most], spread }: Swirl, wind: number, size: number): Float32Array {
  const random = seededRandom(seed), field = new Float32Array(size * size), cosines = new Float32Array(size), sines = new Float32Array(size), step = Math.PI * 2 / size;
  for (let wave = 0; wave < waves; wave++) {
    const spin = wind + Math.PI / 2 + (random() + random() + random() - 1.5) * spread, k = lerp(least, most, random() ** 1.6), kx = Math.round(Math.cos(spin) * k), kz = Math.round(Math.sin(spin) * k), phase = random() * Math.PI * 2, high = 1 / (1 + Math.hypot(kx, kz) / SEA_WEATHER.falloff);
    for (let column = 0; column < size; column++) {
      cosines[column] = Math.cos(kx * column * step + phase) * high;
      sines[column] = Math.sin(kx * column * step + phase) * high;
    }
    for (let row = 0; row < size; row++) {
      const c = Math.cos(kz * row * step), s = Math.sin(kz * row * step);
      for (let column = 0; column < size; column++) field[row * size + column] = (field[row * size + column] ?? 0) + (cosines[column] ?? 0) * c - (sines[column] ?? 0) * s;
    }
  }
  let sum = 0;
  for (const value of field) sum += value * value;
  const scale = 1 / Math.max(Math.sqrt(sum / field.length), 1e-6);
  return field.map((value) => value * scale);
}

export function breezeOf(broad: number, line: number, fine: number): number {
  const { ruffled, slick } = SEA_WEATHER, blown = lerp(ruffled.least, 1, smoothstep(ruffled.level[0], ruffled.level[1], broad + fine * ruffled.torn));
  return lerp(blown, slick.force, (1 - smoothstep(slick.wide[0], slick.wide[1], Math.abs(line + fine * slick.torn))) * slick.share);
}

export function seaWeather(wind: number, size: number = SEA_WEATHER.size): Uint8Array<ArrayBuffer> {
  const { broad, lines, fine, held } = SEA_WEATHER, wide = swirls(broad, wind, size), long = swirls(lines, wind, size), small = swirls(fine, wind, size), pixels = new Uint8Array(size * size * 4), byte = (value: number): number => Math.round(clamp(value, 0, 1) * 255);
  for (let i = 0; i < size * size; i++) {
    const b = wide[i] ?? 0, l = long[i] ?? 0, f = small[i] ?? 0;
    pixels.set([byte(breezeOf(b, l, f)), byte(f / held + 0.5), byte(b / held + 0.5), byte(l / held + 0.5)], i * 4);
  }
  return pixels;
}

export function offShore(depths: Uint8Array, size: number, cell: number): Uint8Array<ArrayBuffer> {
  const far = Float32Array.from(depths, (depth) => (depth > 0 ? size * 2 : 0)), slant = Math.SQRT2;
  const relax = (at: number, row: number, column: number, ahead: number): void => {
    let least = far[at] ?? 0;
    const look = (rows: number, columns: number, metres: number): void => {
      const r = row + rows, c = column + columns;
      if (r >= 0 && r < size && c >= 0 && c < size) least = Math.min(least, (far[r * size + c] ?? 0) + metres);
    };
    look(0, -ahead, 1);
    look(-ahead, 0, 1);
    look(-ahead, -ahead, slant);
    look(-ahead, ahead, slant);
    far[at] = least;
  };
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) relax(row * size + column, row, column, 1);
  for (let row = size - 1; row >= 0; row--) for (let column = size - 1; column >= 0; column--) relax(row * size + column, row, column, -1);
  return Uint8Array.from(far, (steps) => Math.round(clamp(steps * cell / SEA_WEATHER.shore, 0, 1) * 255));
}
