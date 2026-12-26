import { SWELL, SWELL_WAVE, swellHeight } from '../../../sim/mirage/swell.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import type { DustPuff, RisePlan } from './rise-plan.ts';
import { onSwell, swellSections } from './swell-plan.ts';

export const SWELL_DUST = {
  seed: 5177,
  pace: 62,
  rim: { count: 2, lateral: [9.8, 12.4], above: [-0.6, 0.5], out: [0.6, 3], up: [0.4, 2.2], late: [0.15, 0.6], life: [1.7, 3], size: [1, 1.7], grown: [3.6, 6.4], density: [0.34, 0.6], thin: [0.15, 0.6] },
  foot: { count: 1, lateral: [-3.6, 1.5], above: [-0.1, 0.1], out: [-1.6, 0.4], up: [0.1, 0.7], late: [0, 0.3], life: [1.1, 2], size: [0.6, 1], grown: [2, 3.8], density: [0.2, 0.4], thin: [0.4, 0.8] },
  drag: [1.2, 2.2], rise: [-0.5, 0.5], wide: [1.2, 1.9], grow: [1.1, 2], spin: [-3, 3], wind: 0.5, lit: 0.4,
  low: { metres: 2, grown: 0.5, density: 0.3 },
} as const;

const { from, rate, flipMetres } = SWELL_WAVE, metresPerSecond = rate * SWELL_DUST.pace;
export const SWELL_TAKES = (SWELL.to - from + flipMetres) / metresPerSecond;
export const risesAt = (station: number): number => (station - from) / metresPerSecond;

type Range = readonly [number, number];
const pick = (random: Random, [low, high]: Range): number => between(random, low, high);

export function planSwellDust(track: Track): RisePlan {
  const { rim, foot, drag, rise, wide, grow, spin, wind, lit, low } = SWELL_DUST, random = seededRandom(SWELL_DUST.seed), puffs: DustPuff[] = [], turn = flipMetres / metresPerSecond, frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  for (const { from: start, to } of swellSections(track)) for (const family of [rim, foot]) for (let i = 0; i < family.count; i++) {
    const station = pick(random, [start, to]), share = Math.min(1, swellHeight(station, SWELL.outer) / low.metres), out = pick(random, family.out), { nx, nz } = frameAlong(track, station, frame);
    puffs.push({
      from: onSwell(track, station, pick(random, family.lateral), pick(random, family.above)), way: [nx * out, pick(random, family.up), nz * out], born: risesAt(station) + turn * pick(random, family.late), life: pick(random, family.life),
      drag: pick(random, drag), rise: pick(random, rise), size: [pick(random, family.size), pick(random, family.grown) * (low.grown + (1 - low.grown) * share)], wide: pick(random, wide), lead: 0, grow: pick(random, grow), spin: pick(random, spin),
      density: pick(random, family.density) * (low.density + (1 - low.density) * share), thin: pick(random, family.thin), lit, falls: 0, wind,
    });
  }
  return { clouds: [], puffs, curtains: [], clods: [], slabs: [] };
}
