import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { STATION } from '../../sim/mirage/course.ts';
import { inHeadland, LAND } from '../../src/world/mirage/ground-plan.ts';
import { bankTop, walled } from '../../src/world/mirage/wall.ts';
import type { Land } from './land.ts';

export const SOFTEN = {
  cells: 7, from: [60, 240], share: 0.72, tall: 0.86, tallFrom: [120, 420], shelf: 22,
  cape: { past: 30, from: [9, 16], mouth: 0.88, wild: 0.16, along: [16, 52] },
  bank: { from: 20, slope: 0.66, until: 78, fade: 26, blend: 3 },
} as const;

export function smoothed(values: Float32Array, size: number, reach: number): Float32Array {
  let from = values;
  for (const stride of [1, size, 1, size]) {
    const to = new Float32Array(from.length), across = stride === 1 ? size : 1;
    for (let line = 0; line < size; line++) {
      const start = line * across, at = (k: number): number => from[start + clamp(k, 0, size - 1) * stride] ?? 0;
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += at(k);
      for (let k = 0; k < size; k++) {
        to[start + k * stride] = sum / (reach * 2 + 1);
        sum += at(k + reach + 1) - at(k - reach);
      }
    }
    from = to;
  }
  return from;
}

const softMin = (a: number, b: number, blend: number): number => {
  const share = clamp(0.5 + 0.5 * (b - a) / blend, 0, 1);
  return b + (a - b) * share - blend * share * (1 - share);
};

export const lowered = (height: number, side: number): number => height > 0 ? height * (1 - (1 - SOFTEN.tall) * smoothstep(...SOFTEN.tallFrom, side)) : height;

export function settled(land: Land): Float32Array {
  const { size, heights, station, lateral } = land, soft = smoothed(heights, size, SOFTEN.cells), done = new Float32Array(heights.length), { bank, cape } = SOFTEN;
  for (let i = 0; i < done.length; i++) {
    const side = lateral[i] ?? 0, on = station[i] ?? 0, plain = heights[i] ?? 0;
    if (walled(on) && side > -4 && side < SOFTEN.shelf) {
      done[i] = bankTop(on);
      continue;
    }
    const along = Math.min(on - STATION.tunnelFrom, STATION.tunnelTo - on), calm = inHeadland(on) && Math.abs(side) < LAND.flankReach + cape.past;
    const share = calm ? lerp(cape.mouth, cape.wild, smoothstep(...cape.along, along)) * smoothstep(...cape.from, Math.abs(side)) : smoothstep(...SOFTEN.from, side) * SOFTEN.share;
    const soften = lerp(plain, soft[i] ?? plain, share), roof = bankTop(on) + (side - bank.from) * bank.slope, capped = walled(on) && side > 0 && side < bank.until ? softMin(soften, roof, bank.blend) : soften;
    const height = walled(on) && side > 0 ? lerp(capped, soften, smoothstep(bank.until - bank.fade, bank.until, side)) : soften;
    done[i] = lowered(height, side);
  }
  return done;
}
