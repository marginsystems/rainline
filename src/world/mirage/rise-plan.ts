import { clamp } from '../../../sim/math.ts';
import { roadLift } from '../../../sim/mirage/course.ts';
import { nightShare, TURN } from '../../../sim/mirage/world.ts';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { coarseLocator, type Bearing } from './ground-plan.ts';
import { RUMBLE } from './rumble.ts';
import type { Triple } from './solid.ts';
import { riseLift } from './turning.ts';
import { bankTop } from './wall.ts';

export type Ledge = readonly [across: number, along: number, top: number];

export interface RisingTower {
  readonly foot: readonly [x: number, ground: number, z: number, tall: number];
  readonly stand: readonly [x: number, z: number, yaw: number];
  readonly ledges: readonly Ledge[];
}

export const RISING: readonly RisingTower[] = [
  { foot: [592, 41.8, 224, 89], stand: [598.2, 219.3, 1.77], ledges: [[17.4, 17.4, 131]] },
  { foot: [564, 36.6, 270, 55], stand: [552.7, 277.6, -1.84], ledges: [[21.6, 18, 91.2]] },
  { foot: [588, 42.6, 181, 94], stand: [586.8, 180.7, -1.82], ledges: [[24, 14.4, 103.8], [19.2, 9.6, 118.6], [9.6, 4.8, 129.7]] },
  { foot: [515, 18.1, 265, 92], stand: [502.4, 270.6, -2.02], ledges: [[21.6, 18, 109.8]] },
  { foot: [530, 18.9, 222, 89], stand: [536.5, 238.5, -1.89], ledges: [[30.2, 26.6, 37.8], [25.2, 21.6, 107.4]] },
  { foot: [545, 20.2, 181, 90], stand: [551.2, 195, -1.79], ledges: [[29, 23, 38.7], [24, 18, 110.7]] },
  { foot: [573, 41.5, 69, 96], stand: [578.7, 74, -1.53], ledges: [[16.8, 22.4, 103.9], [11.2, 16.8, 120.9]] },
  { foot: [575, 53.3, 25, 96], stand: [585.6, 36, -1.59], ledges: [[26, 26, 85.9], [21, 21, 132]] },
  { foot: [540, 19.5, 126, 91], stand: [552.2, 130.9, -1.48], ledges: [[29, 29, 38.7], [24, 24, 110.7]] },
  { foot: [574, 59.3, -12, 72], stand: [569.4, -3.7, -1.83], ledges: [[24, 14.4, 97.9], [19.2, 9.6, 112.7], [9.6, 4.8, 123.8]] },
  { foot: [531, 27.4, 59, 83], stand: [542.5, 66.4, -1.17], ledges: [[29, 26, 38.7], [24, 21, 110.7]] },
  { foot: [530, 46, -19, 51], stand: [540.1, -28.9, -1.51], ledges: [[18, 21, 90], [12, 15, 97]] },
  { foot: [518, 29.3, 27, 63], stand: [520.2, 22.4, -0.94], ledges: [[22.4, 22.4, 58.4], [16.8, 16.8, 75.4]] },
  { foot: [490, 44.7, -41, 40], stand: [495.3, -40.9, -1.58], ledges: [[23.8, 9.6, 85.2]] },
  { foot: [474, 24.3, -2, 52], stand: [470.7, -15.8, -0.64], ledges: [[21.6, 18, 76.5]] },
];

export const RISE = {
  seed: 9301,
  watched: 788,
  slope: 0.36,
  wind: [0.05, 0, 3.1],
  sit: 0.27,
  light: [0.86, 0.36, 0.32],
  bulk: { round: [1, 1.5, 1], middle: 6 },
  nearer: { metres: [110, 230], size: 0.64 },
  road: { car: 3.5, lanes: 7.5, step: 0.25, shorter: 0.8, least: 0.12 },
  tongues: {
    count: 5, beads: 4, born: [-0.42, 0.4], later: 0.3, round: 4.2, clear: 1.5, below: 2, reach: [14, 42], least: 0.2, sideways: 0.62, aside: 0.2, up: [0, 0.04], rise: [-0.5, 0.8], size: [8, 13], grown: [32, 20], uneven: [0.66, 1.36], crisp: 0.45, wide: [1.4, 2.4], life: [2.6, 4.2], drag: [1.2, 1.9], grow: [1.1, 1.9],
    spin: [-3, 3], density: [0.74, 1], thin: [0.05, 0.5], wind: 0.5,
  },
  sheet: {
    count: 6, born: [-0.4, 0.4], round: 3.8, clear: 2, below: 2, reach: [8, 46], up: [0, 0.4], rise: [-0.3, 0.4], size: [11, 16], grown: [24, 40], wide: [1.8, 2.7], life: [2.6, 4], drag: [1, 1.7], grow: [1, 1.6], spin: [0, 0], density: [0.42, 0.7], thin: [0.45, 0.9], wind: 0.6,
  },
  boil: {
    count: 6, born: [-0.36, 0.7], round: 3.4, clear: 1, below: 2, reach: [2, 9], up: [3, 18], rise: [-1.8, 0.4], size: [9, 14], grown: [20, 35], wide: [1, 1.6], life: [2.3, 3.6], drag: [1.5, 2.4], grow: [1.2, 2], spin: [-5, 5], density: [0.6, 0.9], thin: [0.15, 0.6], wind: 0.6,
  },
  veil: {
    count: 2, born: [-0.1, 0.9], round: 3, clear: 3, below: 0, reach: [4, 18], up: [6, 26], rise: [-1.6, 0.4], size: [13, 19], grown: [30, 44], wide: [1.1, 1.8], life: [2.6, 4], drag: [1.6, 2.4], grow: [0.9, 1.4], spin: [-1, 1], density: [0.14, 0.3], thin: [0.86, 1], wind: 0.9,
  },
  street: {
    stations: [776, 902], every: 18, lateral: 19.4, tall: 16, count: 4, born: [-0.2, 0.5], along: 9, reach: [0.5, 3], up: [0.1, 1.2], sinks: 3, rise: [-1.4, 0.4], size: [4, 6], grown: [8, 11], wide: [1.2, 1.6], life: [2.2, 3.7], drag: [1.3, 2.1], grow: [0.9, 1.3],
    spin: [-3, 3], density: [0.34, 0.6], thin: [0.2, 0.7], wind: 0.3,
  },
  curtains: { across: [5, 14], gap: [0.4, 6], out: 1, seen: 0.2, most: 3, sooner: 0.05, flows: [1, 2.2], speed: [14, 24], long: [16, 40], density: [0.4, 0.68], belts: [0.5, 0.76], belt: 0.5, soft: [1.5, 10], least: 9 },
  clods: { count: 15, edge: 0.7, late: 1.5, hurled: [1.7, 5.5], thrown: [-2, 3.5], aside: [-2, 2], size: [0.6, 1.7], small: 1.6, spin: [1.5, 7], falls: 14, below: 7 },
  slabs: { count: 11, round: 3.9, out: [0.6, 5], wide: [2.4, 5.6], thick: [0.7, 1.4], lean: [0.35, 1.15], sooner: 0.34, spread: 0.4, takes: 0.42, high: [0.6, 2.3], buried: 4.5, sinks: [2.1, 3.3] },
} as const;

export const TAKES = (TURN.nightTo - TURN.nightFrom) / RUMBLE.pace;

export interface DustPuff {
  readonly from: Triple;
  readonly way: Triple;
  readonly born: number;
  readonly life: number;
  readonly drag: number;
  readonly rise: number;
  readonly size: readonly [number, number];
  readonly wide: number;
  readonly lead: number;
  readonly grow: number;
  readonly spin: number;
  readonly density: number;
  readonly thin: number;
  readonly lit: number;
  readonly falls: number;
  readonly wind: number;
}

export interface DustCloud {
  readonly at: Triple;
  readonly breaks: number;
  readonly puffs: readonly DustPuff[];
}

export interface Curtain {
  readonly at: Triple;
  readonly along: readonly [number, number];
  readonly width: number;
  readonly begins: number;
  readonly flows: number;
  readonly speed: number;
  readonly long: number;
  readonly density: number;
  readonly ground: number;
  readonly soft: number;
}

export interface Clod {
  readonly at: Triple;
  readonly released: number;
  readonly fly: Triple;
  readonly size: Triple;
  readonly spin: Triple;
  readonly floor: number;
}

export interface Slab {
  readonly at: Triple;
  readonly breaks: number;
  readonly out: readonly [number, number];
  readonly size: Triple;
  readonly lean: number;
  readonly high: number;
}

export interface RisePlan {
  readonly clouds: readonly DustCloud[];
  readonly puffs: readonly DustPuff[];
  readonly curtains: readonly Curtain[];
  readonly clods: readonly Clod[];
  readonly slabs: readonly Slab[];
}

type Range = readonly [number, number];
type Family = typeof RISE.tongues | typeof RISE.sheet | typeof RISE.boil | typeof RISE.veil;

const pick = (random: Random, [low, high]: Range): number => between(random, low, high);
const LIGHT = Math.hypot(...RISE.light), BARE: Ledge = [16, 16, 60];

export function breaksAt(track: Track, [x, , z]: Triple, tall: number): number {
  for (let station: number = TURN.nightFrom; station < TURN.nightTo; station++) {
    const eye = sampleAt(track, station), night = nightShare(station);
    if (-riseLift(night, Math.hypot(x - eye.x, z - eye.z)) < tall) return night;
  }
  return 1;
}

export interface DustPlace {
  readonly at: Triple;
  readonly ground: number;
  readonly size: number;
}

export function dustAt({ from, way, born, life, drag, rise, size, grow, falls, wind }: DustPuff, clock: number): DustPlace | null {
  const age = clock - born;
  if (age <= 0 || age >= life) return null;
  const gone = 1 - Math.exp(-drag * age), wide = size[0] + (size[1] - size[0]) * (1 - Math.exp(-grow * age)), ground = from[1] - falls * gone;
  return { at: [from[0] + way[0] * gone + RISE.wind[0] * wind * age, ground + Math.max(way[1] * gone + rise * age, wide * RISE.sit), from[2] + way[2] * gone + RISE.wind[2] * wind * age], ground, size: wide };
}

export const boxedAt = ([x, z, yaw]: RisingTower['stand'], across: number, along: number): readonly [number, number] => [x + across * Math.cos(yaw) + along * Math.sin(yaw), z - across * Math.sin(yaw) + along * Math.cos(yaw)];

export function rimAt(stand: RisingTower['stand'], [across, along]: Ledge, way: number, clear: number): readonly [number, number] {
  const cos = Math.cos(way) * Math.cos(stand[2]) - Math.sin(way) * Math.sin(stand[2]), sin = Math.cos(way) * Math.sin(stand[2]) + Math.sin(way) * Math.cos(stand[2]);
  const reach = 1 / Math.max(Math.abs(cos) / (across / 2 + clear), Math.abs(sin) / (along / 2 + clear));
  return boxedAt(stand, cos * reach, sin * reach);
}

export function hidesRoad(puff: DustPuff, locate: (x: number, z: number) => Bearing): boolean {
  const { car, lanes, step } = RISE.road;
  for (let age = step; age < puff.life; age += step) {
    const place = dustAt(puff, puff.born + age);
    if (!place) continue;
    const { station, lateral } = locate(place.at[0], place.at[2]);
    if (place.at[1] - place.size / 2 - roadLift(station) < car && Math.abs(lateral) - place.size * Math.max(puff.wide, 1) / 2 < lanes) return true;
  }
  return false;
}

function litOf([x, y, z]: Triple, { at, size }: { readonly at: Triple; readonly size: number }): number {
  const { round, middle } = RISE.bulk, away = [(at[0] - x) * round[0], (at[1] - y - middle) * round[1], (at[2] - z) * round[2]] as const, long = Math.hypot(...away, size / 2);
  return (away[0] * RISE.light[0] + away[1] * RISE.light[1] + away[2] * RISE.light[2]) / (long * LIGHT);
}

export function planRise(track: Track): RisePlan {
  const { tongues } = RISE, random = seededRandom(RISE.seed), eye = sampleAt(track, RISE.watched), locate = coarseLocator(track), clouds: DustCloud[] = [], curtains: Curtain[] = [], clods: Clod[] = [], slabs: Slab[] = [];
  const lit = (at: Triple, puff: DustPuff): DustPuff => ({ ...puff, lit: litOf(at, dustAt(puff, puff.born + puff.life / 2) ?? { at: puff.from, size: puff.size[1] }) });
  for (const { foot: [x, ground, z, tall], stand, ledges } of RISING) {
    const at: Triple = [x, ground, z], breaks = breaksAt(track, at, tall), from = breaks * TAKES, towards = Math.atan2(eye.z - stand[1], eye.x - stand[0]), base = ledges[0] ?? BARE, puffs: DustPuff[] = [];
    const { metres: [close, wide], size: least } = RISE.nearer, scale = least + (1 - least) * clamp((Math.hypot(eye.x - x, eye.z - z) - close) / (wide - close), 0, 1);
    const slope = (px: number, pz: number): number => ground - ((px - x) * Math.cos(towards) + (pz - z) * Math.sin(towards)) * RISE.slope;
    const puff = (family: Family, aside: number, reach: number, born: number, up: number, grown: number, lead = 0): void => {
      const way = towards + aside, [px, pz] = rimAt(stand, base, way, family.clear), small = pick(random, family.size) * scale, large = grown * scale, downhill = Math.max(Math.cos(aside), 0) * RISE.slope;
      const whole: DustPuff = {
        from: [px, slope(px, pz) - family.below, pz], way: [Math.cos(way) * reach, up, Math.sin(way) * reach], born: from + born, life: pick(random, family.life), drag: pick(random, family.drag), rise: pick(random, family.rise), size: [small, large],
        wide: pick(random, family.wide), lead, grow: pick(random, family.grow), spin: pick(random, family.spin), density: pick(random, family.density), thin: pick(random, family.thin), lit: 0, falls: downhill * reach, wind: family.wind,
      };
      let room = 1, fits = whole;
      while (room > RISE.road.least && hidesRoad(fits, locate)) {
        room *= RISE.road.shorter;
        fits = { ...whole, way: [whole.way[0] * room, up * room, whole.way[2] * room], falls: whole.falls * room, size: [small * room, large * room], wide: 1 + (whole.wide - 1) * room };
      }
      puffs.push(lit(at, fits));
    };
    const spread = (i: number, { count, round }: Family): number => ((i + random()) / count - 0.5) * round;
    for (const family of [RISE.veil, RISE.boil, RISE.sheet]) for (let i = 0; i < family.count; i++) puff(family, spread(i, family), pick(random, family.reach), pick(random, family.born), pick(random, family.up), pick(random, family.grown));
    for (let i = 0; i < tongues.count; i++) {
      const aside = spread(i, tongues), long = pick(random, tongues.reach) * (tongues.sideways + (1 - tongues.sideways) * Math.max(Math.cos(aside), 0)), born = pick(random, tongues.born);
      for (let bead = 0; bead < tongues.beads; bead++) {
        const share = (bead + random()) / tongues.beads, reach = long * (tongues.least + (1 - tongues.least) * share), [wall, tip] = tongues.grown;
        puff(tongues, aside + (random() - 0.5) * 2 * tongues.aside, reach, born + random() * tongues.later, reach * pick(random, tongues.up), (wall + (tip - wall) * share) * pick(random, tongues.uneven), clamp((share - tongues.crisp) / (1 - tongues.crisp), 0, 1));
      }
    }
    clouds.push({ at, breaks, puffs });
    curtains.push(...hang(random, track, eye, { foot: [x, ground, z, tall], stand, ledges }));
    clods.push(...hurl(random, track, towards, { foot: [x, ground, z, tall], stand, ledges }, slope));
    for (let i = 0; i < RISE.slabs.count; i++) {
      const { slabs: slab } = RISE, way = towards + ((i + random()) / slab.count - 0.5) * slab.round, [px, pz] = rimAt(stand, base, way, pick(random, slab.out));
      slabs.push({ at: [px, slope(px, pz), pz], breaks: from - slab.sooner + random() * slab.spread, out: [Math.cos(way), Math.sin(way)], size: [pick(random, slab.wide), pick(random, slab.thick), pick(random, slab.wide)], lean: pick(random, slab.lean), high: pick(random, slab.high) });
    }
  }
  const { street } = RISE;
  for (let station: number = street.stations[0]; station <= street.stations[1]; station += street.every) {
    const spot = sampleAt(track, station), at: Triple = [spot.x + spot.nx * street.lateral, bankTop(station), spot.z + spot.nz * street.lateral], breaks = breaksAt(track, at, street.tall), from = breaks * TAKES;
    clouds.push({
      at, breaks, puffs: Array.from({ length: street.count }, (): DustPuff => {
        const along = between(random, -street.along, street.along), reach = pick(random, street.reach);
        return lit(at, {
          from: [at[0] + spot.tx * along, at[1], at[2] + spot.tz * along], way: [-spot.nx * reach, pick(random, street.up), -spot.nz * reach], born: from + pick(random, street.born), life: pick(random, street.life), drag: pick(random, street.drag), rise: pick(random, street.rise),
          size: [pick(random, street.size), pick(random, street.grown)], wide: pick(random, street.wide), lead: 0, grow: pick(random, street.grow), spin: pick(random, street.spin), density: pick(random, street.density), thin: pick(random, street.thin), lit: 0, falls: street.sinks, wind: street.wind,
        });
      }),
    });
  }
  const away = (puff: DustPuff): number => {
    const { at } = dustAt(puff, puff.born + puff.life / 2) ?? { at: puff.from };
    return Math.hypot(at[0] - eye.x, at[2] - eye.z);
  };
  const puffs = clouds.flatMap((cloud) => cloud.puffs).map((puff) => ({ puff, far: away(puff) })).sort((a, b) => b.far - a.far).map(({ puff }) => puff);
  return { clouds, puffs, curtains, clods, slabs };
}

function hang(random: Random, track: Track, eye: { readonly x: number; readonly z: number }, { foot: [x, ground, z, tall], stand, ledges }: RisingTower): Curtain[] {
  const { curtains: cloth } = RISE, hung: Curtain[] = [], lowest = ledges[0];
  const belts = lowest === undefined ? [] : cloth.belts.map((share): readonly [Ledge, number, number] => {
    const high = ground + tall * share, wall = ledges.find(([, , top]) => top > high) ?? lowest;
    return [[wall[0], wall[1], high], cloth.belt, cloth.soft[1]];
  });
  for (const [[across, along, top], strength, soft] of [...ledges.map((ledge): readonly [Ledge, number, number] => [ledge, 1, cloth.soft[0]]), ...belts]) {
    if (top - ground < cloth.least) continue;
    for (const [wide, deep, turn] of [[across, along, 0], [along, across, Math.PI / 2], [across, along, Math.PI], [along, across, -Math.PI / 2]] as const) {
      const outX = Math.sin(stand[2] + turn), outZ = Math.cos(stand[2] + turn), viewX = eye.x - stand[0], viewZ = eye.z - stand[1];
      if ((outX * viewX + outZ * viewZ) / Math.hypot(viewX, viewZ) < cloth.seen) continue;
      const midX = stand[0] + outX * (deep / 2 + cloth.out), midZ = stand[1] + outZ * (deep / 2 + cloth.out), begins = breaksAt(track, [x, ground, z], top - ground) * TAKES - cloth.sooner;
      let at = -wide / 2 + random() * cloth.gap[0];
      for (let i = 0; i < cloth.most; i++) {
        const width = Math.min(pick(random, cloth.across), wide / 2 - at), middle = at + width / 2;
        if (width < cloth.across[0] / 2) break;
        hung.push({ at: [midX + outZ * middle, top, midZ - outX * middle], along: [outZ, -outX], width, begins, flows: pick(random, cloth.flows), speed: pick(random, cloth.speed), long: pick(random, cloth.long), density: pick(random, cloth.density) * strength, ground, soft });
        at += width + pick(random, cloth.gap);
      }
    }
  }
  return hung;
}

function hurl(random: Random, track: Track, towards: number, { foot: [x, ground, z], stand, ledges }: RisingTower, slope: (x: number, z: number) => number): Clod[] {
  const { clods: clod } = RISE;
  return Array.from({ length: clod.count }, (_, i): Clod => {
    const ledge = ledges[i % ledges.length] ?? BARE, way = towards + (random() - 0.5) * Math.PI, [px, pz] = rimAt(stand, ledge, way, clod.edge), out = pick(random, clod.hurled), aside = pick(random, clod.aside), size = clod.size[0] + (clod.size[1] - clod.size[0]) * random() ** clod.small;
    return {
      at: [px, ledge[2], pz], released: breaksAt(track, [x, ground, z], ledge[2] - ground) * TAKES + random() * clod.late, fly: [Math.cos(way) * out - Math.sin(way) * aside, pick(random, clod.thrown), Math.sin(way) * out + Math.cos(way) * aside],
      size: [size, size * between(random, 0.55, 0.9), size * between(random, 0.7, 1.2)], spin: [pick(random, clod.spin), pick(random, clod.spin), random() * Math.PI * 2], floor: slope(px, pz) - clod.below,
    };
  });
}
