import { HUMP_WAVE, humpBegins, humpRise } from '../../../sim/mirage/hump.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { humpBlocks } from './hump-plan.ts';
import type { Clod, DustPuff, RisePlan } from './rise-plan.ts';

export const HUMP_DUST = {
  seed: 2811,
  ahead: { count: 5, stations: [28, 98], lateral: [-12, 12], above: [0, 0.4], out: [0, 0], back: [-1, 3], up: [1.5, 6], late: [-0.42, -0.06], life: [1.5, 2.8], size: [1.4, 2.6], grown: [6, 11], density: [0.7, 1], thin: [0.1, 0.45] },
  lip: { count: 3, stations: [38, 106], lateral: [-11.8, 11.8], above: [-1.5, 0.2], out: [0, 0], back: [0.5, 4], up: [0.5, 4], late: [0.2, 0.6], life: [1.1, 2.1], size: [1.4, 2.4], grown: [5, 9], density: [0.5, 0.8], thin: [0.25, 0.65] },
  flank: { count: 6, stations: [30, 150], lateral: [12, 14.4], above: [0, 1.2], out: [0.5, 5], back: [-1, 2], up: [1.5, 7], late: [-0.3, 0.45], life: [1.7, 3.2], size: [1.8, 3], grown: [9, 16], density: [0.7, 1], thin: [0.1, 0.5] },
  crest: { count: 5, stations: [46, 112], lateral: [-12, 12], above: [0.3, 1.5], out: [0, 0], back: [-4, 1], up: [3, 9], late: [0.12, 0.6], life: [1.7, 3], size: [2.4, 4.4], grown: [11, 18], density: [0.5, 0.85], thin: [0.25, 0.7] },
  clods: { count: 7, stations: [36, 116], lateral: [-12.2, 12.2], above: [-1.2, 0.2], out: [-2.4, 2.4], back: [0.5, 6], up: [3, 10], late: [0.08, 0.55], size: [0.2, 1], small: 2, spin: [2, 9], below: 0.9 },
  first: 0.02,
  drag: [1.1, 2.1], rise: [-0.5, 0.5], wide: [1.2, 1.9], grow: [1.1, 2], spin: [-2.4, 2.4], wind: 0.5, lit: 0.55,
} as const;

type Range = readonly [number, number];
const pick = (random: Random, [low, high]: Range): number => between(random, low, high);

export function planHumpDust(track: Track): RisePlan {
  const { ahead, lip, flank, crest, clods: clod, drag, rise, wide, grow, spin, wind, lit } = HUMP_DUST, random = seededRandom(HUMP_DUST.seed), puffs: DustPuff[] = [], clods: Clod[] = [], frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const within = ([from, to]: Range, station: number): boolean => station >= from && station <= to;
  for (const { from: station, middle } of humpBlocks()) {
    const { x, z, tx, tz, nx, nz } = frameAlong(track, station, frame), road = track.relief?.height(station, 0, 0) ?? 0;
    for (const family of [ahead, lip, flank, crest]) for (let i = 0; i < family.count; i++) {
      if (!within(family.stations, station)) continue;
      const side = family === flank && i % 2 === 1 ? -1 : 1, lateral = pick(random, family.lateral) * side, out = pick(random, family.out) * side, back = pick(random, family.back);
      const born = Math.max(humpBegins(middle) + HUMP_WAVE.lasts * pick(random, family.late), HUMP_WAVE.wakes + HUMP_DUST.first), top = family === lip || family === crest ? humpRise(station, born) : 0;
      puffs.push({
        from: [x + nx * lateral, road + top + pick(random, family.above), z + nz * lateral], way: [nx * out - tx * back, pick(random, family.up), nz * out - tz * back], born: born - HUMP_WAVE.wakes, life: pick(random, family.life),
        drag: pick(random, drag), rise: pick(random, rise), size: [pick(random, family.size), pick(random, family.grown)], wide: pick(random, wide), lead: 0, grow: pick(random, grow), spin: pick(random, spin),
        density: pick(random, family.density), thin: pick(random, family.thin), lit, falls: 0, wind,
      });
    }
    if (within(clod.stations, station)) for (let i = 0; i < clod.count; i++) {
      const lateral = pick(random, clod.lateral), out = pick(random, clod.out), back = pick(random, clod.back), torn = humpBegins(middle) + HUMP_WAVE.lasts * pick(random, clod.late), size = clod.size[0] + (clod.size[1] - clod.size[0]) * random() ** clod.small;
      clods.push({
        at: [x + nx * lateral, road + Math.max(0, humpRise(station, torn) + pick(random, clod.above)), z + nz * lateral], released: torn - HUMP_WAVE.wakes, fly: [nx * out - tx * back, pick(random, clod.up), nz * out - tz * back],
        size: [size, size * between(random, 0.5, 0.85), size * between(random, 0.7, 1.2)], spin: [pick(random, clod.spin), pick(random, clod.spin), random() * Math.PI * 2], floor: road - clod.below,
      });
    }
  }
  return { clouds: [], puffs, curtains: [], clods, slabs: [] };
}
