import * as THREE from 'three';
import { nightShare, TURN } from '../../../sim/mirage/world.ts';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { puffSheets } from '../../fx/puff-sheets.ts';
import { between, seededRandom, type Random } from '../random.ts';
import type { Landmark, LandmarkSite, LandmarkView } from './landmarks.ts';
import type { Puff } from './launch-puffs.ts';
import { buildSmoke, createSmokeLight } from './launch-smoke.ts';
import { createQuakeWatch, RUMBLE } from './rumble.ts';
import type { Triple } from './solid.ts';
import { riseLift } from './turning.ts';
import { bankTop } from './wall.ts';

export const RISE_DUST = {
  seed: 9301,
  order: -4,
  idle: 0.3,
  watched: 756,
  tint: [0.52, 0.4, 0.3],
  lamps: { high: 9, bright: 0.35 },
  feet: [
    [592, 41.8, 224, 89], [564, 36.6, 270, 55], [588, 42.6, 181, 94], [515, 18.1, 265, 92], [530, 18.9, 222, 89], [545, 20.2, 181, 90], [573, 41.5, 69, 96], [575, 53.3, 25, 96], [540, 19.5, 126, 91],
    [574, 59.3, -12, 72], [531, 27.4, 59, 83], [530, 46, -19, 51], [518, 29.3, 27, 63], [490, 44.7, -41, 40], [474, 24.3, -2, 52],
  ],
  burst: {
    count: 7, born: [-0.1, 0.55], round: 4.4, ring: 9, below: 2, reach: [5, 24], up: [0.05, 0.3], downhill: 0.42, follows: 0.55, rise: [0.8, 3], size: [14, 20], grown: [36, 58], life: [3.6, 6], drag: [1.1, 1.8], grow: [0.9, 1.4], spin: [-3, 3],
    density: [0.34, 0.6], wind: 0.5,
  },
  veil: { count: 2, born: [0, 0.4], round: 2.4, ring: 10, reach: 6, share: [0.18, 0.4], falls: [-4, -1.5], size: [14, 20], grown: [36, 50], life: [3, 4.6], drag: [2.1, 2.9], grow: [0.9, 1.3], spin: [-2, 2], density: [0.14, 0.24], wind: 0.6 },
  street: {
    stations: [776, 902], every: 18, lateral: 19.4, tall: 16, count: 4, born: [-0.1, 0.5], along: 9, reach: [0.5, 3], up: [0.3, 2], sinks: 3, rise: [-1.4, 0.5], size: [4.5, 6.5], grown: [10, 14], life: [2.2, 3.7], drag: [1.3, 2.1], grow: [0.9, 1.3],
    spin: [-3, 3], density: [0.22, 0.4], wind: 0.3,
  },
} as const;

export const TAKES = (TURN.nightTo - TURN.nightFrom) / RUMBLE.pace;

export interface DustCloud {
  readonly at: Triple;
  readonly breaks: number;
  readonly puffs: readonly Puff[];
}

type Range = readonly [number, number];
const pick = (random: Random, [low, high]: Range): number => between(random, low, high);

export function breaksAt(track: Track, [x, , z]: Triple, tall: number): number {
  for (let station: number = TURN.nightFrom; station < TURN.nightTo; station++) {
    const eye = sampleAt(track, station), night = nightShare(station);
    if (-riseLift(night, Math.hypot(x - eye.x, z - eye.z)) < tall) return night;
  }
  return 1;
}

export function planRiseDust(track: Track): readonly DustCloud[] {
  const random = seededRandom(RISE_DUST.seed), { feet, burst, veil, street } = RISE_DUST, eye = sampleAt(track, RISE_DUST.watched), clouds: DustCloud[] = [];
  const farFirst = (at: Triple) => (a: Puff, b: Puff): number => {
    const x = at[0] - eye.x, z = at[2] - eye.z;
    return (b.from[0] + b.way[0]) * x + (b.from[2] + b.way[2]) * z - (a.from[0] + a.way[0]) * x - (a.from[2] + a.way[2]) * z;
  };
  for (const [x, ground, z, tall] of feet) {
    const at: Triple = [x, ground, z], breaks = breaksAt(track, at, tall), from = breaks * TAKES, towards = Math.atan2(eye.z - z, eye.x - x), puffs: Puff[] = [];
    for (let i = 0; i < burst.count; i++) {
      const aside = (random() - 0.5) * burst.round, way = towards + aside, reach = pick(random, burst.reach), falls = Math.max(Math.cos(aside), 0) * burst.downhill * reach;
      puffs.push({
        from: [Math.cos(way) * burst.ring, -burst.below, Math.sin(way) * burst.ring], way: [Math.cos(way) * reach, reach * pick(random, burst.up) - falls * burst.follows, Math.sin(way) * reach], born: from + pick(random, burst.born),
        life: pick(random, burst.life), drag: pick(random, burst.drag), rise: pick(random, burst.rise), size: [pick(random, burst.size), pick(random, burst.grown)], grow: pick(random, burst.grow), spin: pick(random, burst.spin),
        density: pick(random, burst.density), heat: 0, floor: -falls, wind: burst.wind,
      });
    }
    for (let i = 0; i < veil.count; i++) {
      const way = towards + (random() - 0.5) * veil.round;
      puffs.push({
        from: [Math.cos(way) * veil.ring, 0, Math.sin(way) * veil.ring], way: [Math.cos(way) * veil.reach, tall * pick(random, veil.share), Math.sin(way) * veil.reach], born: from + pick(random, veil.born), life: pick(random, veil.life),
        drag: pick(random, veil.drag), rise: pick(random, veil.falls), size: [pick(random, veil.size), pick(random, veil.grown)], grow: pick(random, veil.grow), spin: pick(random, veil.spin), density: pick(random, veil.density), heat: 0, floor: 0,
        wind: veil.wind,
      });
    }
    clouds.push({ at, breaks, puffs: puffs.sort(farFirst(at)) });
  }
  for (let station: number = street.stations[0]; station <= street.stations[1]; station += street.every) {
    const spot = sampleAt(track, station), at: Triple = [spot.x + spot.nx * street.lateral, bankTop(station), spot.z + spot.nz * street.lateral], breaks = breaksAt(track, at, street.tall), from = breaks * TAKES;
    const puffs = Array.from({ length: street.count }, (): Puff => {
      const along = between(random, -street.along, street.along), reach = pick(random, street.reach);
      return {
        from: [spot.tx * along, 0, spot.tz * along], way: [-spot.nx * reach, pick(random, street.up), -spot.nz * reach], born: from + pick(random, street.born), life: pick(random, street.life), drag: pick(random, street.drag), rise: pick(random, street.rise),
        size: [pick(random, street.size), pick(random, street.grown)], grow: pick(random, street.grow), spin: pick(random, street.spin), density: pick(random, street.density), heat: 0, floor: -street.sinks, wind: street.wind,
      };
    });
    clouds.push({ at, breaks, puffs: puffs.sort(farFirst(at)) });
  }
  return clouds;
}

export function createDustClock(): (night: number, dt: number) => number | null {
  const watch = createQuakeWatch(), { begins, leap } = RUMBLE;
  let clock: number | null = null, last = Number.NaN;
  return (night, dt) => {
    if (watch(night) === 'rise' || !(Math.abs(night - last) < leap)) clock = night > begins && night < 1 ? night * TAKES : null;
    else if (night <= begins) clock = null;
    else if (clock !== null) clock += night < 1 ? Math.max((night - last) * TAKES, dt * RISE_DUST.idle) : dt;
    last = night;
    return clock;
  };
}

export function buildRiseDust({ track, shared }: Pick<LandmarkSite, 'track' | 'shared'>): Landmark {
  const group = new THREE.Group(), sheets = puffSheets(), { lamps, order, tint } = RISE_DUST, clock = createDustClock();
  const views = planRiseDust(track).map(({ at: [x, y, z], puffs }) => {
    const middle = new THREE.Vector3(x, y + lamps.high, z), light = createSmokeLight(sheets.light, sheets.shade, middle, y);
    light.uLamps.value = lamps.bright;
    const view = buildSmoke('rise dust', puffs, light, shared, order, false, tint);
    view.mesh.position.set(x, y, z);
    group.add(view.mesh);
    return view;
  });
  group.name = 'rise dust';
  return {
    group,
    update({ night, dt }: LandmarkView) {
      const now = clock(night, dt);
      for (const view of views) view.show(now ?? 0, now === null ? 0 : 1);
    },
  };
}
