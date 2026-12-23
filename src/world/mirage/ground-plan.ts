import { clamp, lerp, mod, smoothstep } from '../../../sim/math.ts';
import { roadLift, STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';

export const LAND = {
  coarseStep: 6,
  seaLevel: -7,
  seabed: -26,
  flankReach: 40,
  cliffTop: 10.8,
  terraceTop: 4.3,
  terracesFrom: 106,
  terracesTo: 250,
  slope: 0.6,
  slopeMetres: 70,
  farSlope: 0.34,
  farMetres: 260,
  roll: [0.013, 26],
  headlandTop: 15.5,
  headlandInner: 128,
  headland: {
    rise: 13, riseMetres: 90, roughScale: 0.03, rough: 7, roughFrom: [12, 40], flankFrom: 14, flankSlope: 0.42, narrow: 0.3, narrowMetres: 86, shoreFrom: 12, shoreCurve: 1.25, liftFade: [40, 120],
    front: { top: 12.1, climb: [0, 46], dip: 3.4, dipFrom: [14, 22], shoreFrom: 14.2, shoreCurve: 0.86, until: [0, 60] },
  },
  hillFoot: 13,
  rollLevel: 0.45,
  rollFrom: [20, 120],
  rollGain: 2,
  waterFrom: [1236, 1330],
  waterTo: [1786, 1836],
} as const;

export function noiseAt(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(noiseAt(ix, iy), noiseAt(ix + 1, iy), u), lerp(noiseAt(ix, iy + 1), noiseAt(ix + 1, iy + 1), u), v);
}

export function layeredNoise(x: number, y: number, layers = 4): number {
  let sum = 0, weight = 0.5, total = 0;
  for (let i = 0; i < layers; i++) {
    sum += smoothNoise(x + i * 17.3, y - i * 9.1) * weight;
    total += weight;
    weight *= 0.5;
    x *= 2.03;
    y *= 2.03;
  }
  return sum / total;
}

export interface Bearing {
  readonly station: number;
  readonly lateral: number;
}

export function coarseLocator(track: Track): (x: number, z: number) => Bearing {
  const samples = track.samples.filter((_, i) => i % LAND.coarseStep === 0);
  return (x, z) => {
    let best = Number.POSITIVE_INFINITY, found = samples[0];
    for (const sample of samples) {
      const dx = x - sample.x, dz = z - sample.z, distance = dx * dx + dz * dz;
      if (distance < best) {
        best = distance;
        found = sample;
      }
    }
    if (!found) return { station: 0, lateral: 0 };
    const dx = x - found.x, dz = z - found.z, across = dx * found.nx + dz * found.nz;
    return { station: mod(found.s + dx * found.tx + dz * found.tz, track.length), lateral: Math.sign(across || 1) * Math.sqrt(best) };
  };
}

export const overWater = (station: number): number => smoothstep(...LAND.waterFrom, station) * (1 - smoothstep(...LAND.waterTo, station));

export const terraced = (station: number): boolean => station > LAND.terracesFrom && station < LAND.terracesTo;

export const inHeadland = (station: number): boolean => station >= STATION.tunnelFrom && station <= STATION.tunnelTo;

export function headlandHeight(lateral: number, station: number): number {
  const along = Math.min(station - STATION.tunnelFrom, STATION.tunnelTo - station);
  const { headland } = LAND, { front } = headland, inside = smoothstep(...front.climb, along), deep = smoothstep(...front.until, along);
  const crown = lerp(front.top, LAND.headlandTop + headland.rise * smoothstep(0, headland.riseMetres, along), inside);
  const swell = roadLift(station) * (1 - smoothstep(...headland.liftFade, Math.abs(lateral))) + crown + (layeredNoise(station * headland.roughScale, lateral * headland.roughScale) - 0.5) * headland.rough * smoothstep(...headland.roughFrom, along);
  if (lateral >= 0) return swell + Math.max(0, lateral - headland.flankFrom) * headland.flankSlope - front.dip * smoothstep(...front.dipFrom, lateral) * (1 - inside);
  const reach = LAND.headlandInner * lerp(headland.narrow, 1, smoothstep(0, headland.narrowMetres, along));
  return lerp(swell, LAND.seabed, smoothstep(lerp(front.shoreFrom, headland.shoreFrom, deep), reach, -lateral) ** lerp(front.shoreCurve, headland.shoreCurve, deep));
}

export function hillHeight(lateral: number, station: number, x: number, z: number): number {
  const top = terraced(station) ? LAND.terraceTop : LAND.cliffTop, run = Math.max(0, lateral - LAND.hillFoot);
  const near = Math.min(run, LAND.slopeMetres) * LAND.slope, far = clamp(run - LAND.slopeMetres, 0, LAND.farMetres) * LAND.farSlope;
  const roll = (layeredNoise(x * LAND.roll[0], z * LAND.roll[0]) - LAND.rollLevel) * LAND.roll[1] * smoothstep(...LAND.rollFrom, run) * LAND.rollGain;
  return lerp(top + near + far + roll, LAND.seabed, overWater(station));
}

export function groundAt(at: Bearing, x: number, z: number): number {
  if (inHeadland(at.station) && at.lateral < LAND.flankReach) return headlandHeight(at.lateral, at.station);
  if (at.lateral < 0) return LAND.seabed;
  return hillHeight(at.lateral, at.station, x, z);
}

export const HARBOUR_SITE = {
  station: 1806,
  lateral: [11, 242],
  back: [-13, 68],
  steps: [[-13, -0.6], [11, 2], [29, 8], [47, 16.5], [68, 25.5]],
  rise: 0.9,
  basin: 80,
  approach: 20,
  quayDrop: 6,
  clear: 5,
} as const;

export interface SitePlace {
  readonly lateral: number;
  readonly back: number;
}

export function harbourSite(track: Track): (x: number, z: number) => SitePlace {
  const at = { ...frameAlong(track, HARBOUR_SITE.station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }) };
  return (x, z) => ({ lateral: (x - at.x) * at.nx + (z - at.z) * at.nz, back: (x - at.x) * at.tx + (z - at.z) * at.tz });
}

export function harbourLevel({ lateral, back }: SitePlace): number {
  const { steps, rise } = HARBOUR_SITE, [from, to] = HARBOUR_SITE.lateral, first = steps[0], last = steps[steps.length - 1] ?? first;
  const beside = Math.max(0, lateral - to, from - HARBOUR_SITE.approach - lateral) * rise, ahead = first[0] - back;
  if (ahead > 0) return lerp(first[1], LAND.seabed, clamp(ahead / HARBOUR_SITE.quayDrop, 0, 1)) + beside + Math.max(0, ahead - HARBOUR_SITE.basin) * rise;
  let level: number = last[1] + (back - last[0]) * rise;
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1] ?? first, b = steps[i] ?? last;
    if (back <= b[0]) {
      level = lerp(a[1], b[1], (back - a[0]) / (b[0] - a[0]));
      break;
    }
  }
  return level + beside;
}

export function insideHarbour({ lateral, back }: SitePlace): boolean {
  const { clear } = HARBOUR_SITE;
  return lateral > HARBOUR_SITE.lateral[0] - clear && lateral < HARBOUR_SITE.lateral[1] + clear && back > HARBOUR_SITE.back[0] - clear && back < HARBOUR_SITE.back[1] + clear;
}

export const VERGE = { from: 10.55, to: 15.8, lift: 0.012, rise: 0.62 } as const;

export function vergeHeight(lateral: number): number {
  const share = Math.min(1, Math.max(0, (lateral - VERGE.from) / (VERGE.to - VERGE.from)));
  return VERGE.lift + VERGE.rise * share * share;
}
