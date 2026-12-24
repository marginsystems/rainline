import { clamp, lerp, mod, smoothstep } from '../../../sim/math.ts';
import { COURSE_METRES, STATION } from '../../../sim/mirage/course.ts';
import { gradientNoise, rolling } from './field-noise.ts';
import { LAND } from './ground-plan.ts';

const LAP = COURSE_METRES;

export const SCREE = {
  spans: [[1874, LAP + LAND.terracesFrom - 1], [LAP + LAND.terracesTo + 1, LAP + STATION.tunnelFrom - 2], [LAP + STATION.tunnelTo + 4, LAP + 928]],
  laterals: [13, 13.3, 13.65, 14.05, 14.5, 15, 15.55, 16.2, 16.9],
  step: 1.1,
  ends: 7,
  heap: { least: 0.45, most: 2.2, turns: 0.055, gain: 1.15 },
  lumps: { turns: 0.62, across: 0.8, high: 0.3 },
  bedded: 0.05,
  thick: { high: 0.05, by: 0.06 },
  dive: { from: 15.55, metres: 0.9 },
} as const;

const heaps = rolling(gradientNoise(17), 3), lumps = rolling(gradientNoise(23), 2);

const along = (station: number): number => {
  const lapped = mod(station, LAP);
  return lapped < SCREE.spans[0][0] - 1 ? lapped + LAP : lapped;
};

export function screeLift(station: number, lateral: number): number {
  const { spans, laterals, ends, heap, thick } = SCREE, first = laterals[0], last = laterals[laterals.length - 1] ?? first;
  if (lateral <= first) return 0;
  const at = along(station), inside = spans.reduce((most, [from, to]) => Math.max(most, clamp(Math.min(at - from, to - at) / ends, 0, 1)), 0);
  if (inside === 0) return 0;
  const share = clamp((lateral - first) / (last - first), 0, 1), high = lerp(heap.least, heap.most, clamp(0.5 + heaps(at * heap.turns, 0.7) * heap.gain, 0, 1));
  const lump = lumps(at * SCREE.lumps.turns, lateral * SCREE.lumps.across) * SCREE.lumps.high;
  return (Math.max(0, high * smoothstep(0, 1, share) + lump * smoothstep(0, 0.3, share)) + thick.high * smoothstep(0, thick.by, share)) * smoothstep(0, 1, inside);
}
