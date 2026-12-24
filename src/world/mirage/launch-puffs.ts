import { clamp } from '../../../sim/math.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { CLIMB, clockAt, flightAt, LAUNCH_CLOCK } from './launch-plan.ts';
import type { Triple } from './solid.ts';

export const PAD = { sea: 0, deck: 20, half: [43, 32], table: 24, base: 26.1, duct: { x: 45, y: 10.5, half: [5, 7] } } as const;

export const PUFFS = {
  cells: 16,
  seeds: { ground: 9101, trail: 9102, vapour: 9103, landing: 9104 },
  jets: {
    count: 150, from: -1.42, over: 6.8, ease: 1.35, leftOf: [5, 3], reach: { left: [104, 262], right: [50, 128] }, shorter: 0.42, spread: 0.62, up: { left: [0.02, 0.16], right: [0.02, 0.34] }, rise: { left: [2.6, 8.4], right: [5.5, 11.5] }, size: [13, 24], late: 0.6,
    grown: [42, 132], few: 1.8, life: [30, 46], drag: [0.5, 0.86], grow: [0.3, 0.5], spin: [-1.5, 1.5], density: [0.6, 1], cooler: 0.4,
  },
  splash: { count: 50, from: -1.3, over: 5.4, ease: 1.2, ring: 7, below: 1, reach: [18, 64], up: [0.06, 0.3], rise: [2.4, 8], size: [8, 14], grown: [30, 52], life: [18, 30], drag: [0.7, 1.2], grow: [0.4, 0.7], spin: [-2, 2], density: [0.7, 0.95], heat: 0.55, sunk: 3 },
  skirt: { count: 60, from: -1.2, over: 4.2, ring: [34, 5, 20], seaward: 0.62, reach: [44, 178], up: 2, deep: 0.8, rise: [0.6, 2.6], size: [15, 23], grown: [38, 66], life: [24, 40], drag: [0.36, 0.6], grow: [0.24, 0.4], spin: [-0.8, 0.8], density: [0.6, 0.86], wind: 1.2 },
  veil: { count: 20, from: -0.6, over: 4.6, at: [24, 18], right: 0.6, reach: [20, 150], up: [0.1, 0.3], aside: [-36, 36], rise: [3, 8], size: [40, 60], grown: [96, 150], life: [20, 34], drag: [0.4, 0.7], grow: [0.2, 0.34], spin: [-0.6, 0.6], density: [0.16, 0.3], wind: 1.3 },
  spray: { count: 26, from: LAUNCH_CLOCK.waterAt, over: 1.7, edge: [43, 12], along: [-8, 8], ring: 8, reach: [8, 24], up: [5, 13], rise: [-3, -1.2], size: [3, 5], grown: [12, 20], life: [2.6, 4.4], drag: [1.2, 2], grow: 0.9, spin: [-1, 1], density: [0.26, 0.46] },
  trail: {
    first: 5, near: 320, nearStep: 5.6, farStep: 25, uneven: [0.6, 1.4], farOver: 900, behind: 74, sooner: 0.9, aside: [3, 17], wider: 1, up: [-6, 6], lean: 0.2, size: [13, 28], grown: [40, 72], high: [3.1, 2.3], life: [70, 96], sway: [[190, 0.4, 26], [83, 2.1, 11], [410, 4.6, 48]], swayOver: 260, swayTurn: 0.83,
    drag: [0.05, 0.075], rise: [-0.3, 0.7], grow: [0.12, 0.26], spin: [-1, 1], density: [0.5, 0.74], thinner: 0.3, heat: 0.18, sunk: 60, wind: 0.35, windPer: 420,
  },
  vapour: { life: [6, 8.5], size: [3.4, 4.6], grown: [15, 23], reach: [3, 7], stray: [-1.4, 1.4], loose: 0.6, rise: [-0.9, 0.1], density: [0.24, 0.46], drag: [0.5, 0.8], grow: [0.12, 0.2], spin: [-1.2, 1.2], sunk: 20, wind: [0.7, 0.86] },
  landing: { count: 112, ahead: 2.1, over: 2.9, ease: 0.8, overEdge: 0.62, inside: 0.6, further: [0.55, 0.45], ring: 9, above: 2, reach: [12, 82], up: [0.02, 0.16], deep: 0.8, rise: [1.2, 5.4], size: [8, 13], late: 0.5, grown: [26, 48], life: [11, 22], drag: [0.7, 1.1], grow: [0.36, 0.6], spin: [-1.6, 1.6], density: [0.62, 0.92], heat: 0.3 },
} as const;

export const PUFF_MOTION = { calm: 0.055, sit: 0.27 } as const;

export interface Puff {
  readonly from: Triple;
  readonly way: Triple;
  readonly born: number;
  readonly life: number;
  readonly drag: number;
  readonly rise: number;
  readonly size: readonly [number, number];
  readonly grow: number;
  readonly spin: number;
  readonly density: number;
  readonly heat: number;
  readonly floor: number;
  readonly wind: number;
}

export interface PuffPlace {
  readonly at: Triple;
  readonly size: number;
}

export function puffAt({ from, way, born, life, drag, rise, size, grow, floor, wind }: Puff, clock: number, blow: Triple): PuffPlace | null {
  const age = clock - born;
  if (age <= 0 || age >= life) return null;
  const gone = 1 - Math.exp(-drag * age), wide = size[0] + (size[1] - size[0]) * (1 - Math.exp(-grow * age)), lift = rise * (1 - Math.exp(-PUFF_MOTION.calm * age)) / PUFF_MOTION.calm;
  const [x, y, z] = [0, 1, 2].map((i) => (from[i] ?? 0) + (way[i] ?? 0) * gone + (blow[i] ?? 0) * wind * age);
  return { at: [x ?? 0, Math.max((y ?? 0) + lift, floor + wide * PUFF_MOTION.sit), z ?? 0], size: wide };
}

type Range = readonly [number, number];
const pick = (random: Random, [low, high]: Range): number => between(random, low, high);
const nearFirst = (a: Puff, b: Puff): number => a.from[2] + a.way[2] - b.from[2] - b.way[2];

export function planGround(): readonly Puff[] {
  const random = seededRandom(PUFFS.seeds.ground), { jets, splash, skirt, veil, spray } = PUFFS, puffs: Puff[] = [];
  for (let i = 0; i < jets.count; i++) {
    const way = i % jets.leftOf[0] < jets.leftOf[1] ? 'left' : 'right', side = way === 'left' ? -1 : 1, share = (i / jets.count) ** jets.ease, wide = (random() + random() - 1) * jets.spread, reach = pick(random, jets.reach[way]) * (1 - share * jets.shorter), lift = pick(random, jets.up[way]);
    puffs.push({
      from: [side * PAD.duct.x, PAD.duct.y + between(random, -1, 1) * PAD.duct.half[0], between(random, -1, 1) * PAD.duct.half[1]], way: [side * Math.cos(wide) * reach, lift * reach, Math.sin(wide) * reach],
      born: jets.from + share * jets.over, life: pick(random, jets.life), drag: pick(random, jets.drag), rise: pick(random, jets.rise[way]), size: [pick(random, jets.size) * (1 + share * jets.late), jets.grown[0] + (jets.grown[1] - jets.grown[0]) * random() ** jets.few],
      grow: pick(random, jets.grow), spin: pick(random, jets.spin), density: pick(random, jets.density), heat: 1 - share * jets.cooler, floor: PAD.sea, wind: 1,
    });
  }
  for (let i = 0; i < splash.count; i++) {
    const share = (i / splash.count) ** splash.ease, spin = random() * Math.PI * 2, reach = pick(random, splash.reach);
    puffs.push({
      from: [Math.cos(spin) * splash.ring, PAD.table - splash.below, Math.sin(spin) * splash.ring], way: [Math.cos(spin) * reach, reach * pick(random, splash.up), Math.sin(spin) * reach], born: splash.from + share * splash.over, life: pick(random, splash.life), drag: pick(random, splash.drag),
      rise: pick(random, splash.rise), size: [pick(random, splash.size), pick(random, splash.grown)], grow: pick(random, splash.grow), spin: pick(random, splash.spin), density: pick(random, splash.density), heat: splash.heat, floor: PAD.deck - splash.sunk, wind: 1,
    });
  }
  for (let i = 0; i < skirt.count; i++) {
    const share = i / skirt.count, spin = random() * Math.PI * 2, reach = pick(random, skirt.reach) * (Math.cos(spin) > 0 ? skirt.seaward : 1);
    puffs.push({
      from: [Math.cos(spin) * skirt.ring[0], skirt.ring[1], Math.sin(spin) * skirt.ring[2]], way: [Math.cos(spin) * reach, skirt.up, Math.sin(spin) * reach * skirt.deep], born: skirt.from + share * skirt.over, life: pick(random, skirt.life), drag: pick(random, skirt.drag),
      rise: pick(random, skirt.rise), size: [pick(random, skirt.size), pick(random, skirt.grown)], grow: pick(random, skirt.grow), spin: pick(random, skirt.spin), density: pick(random, skirt.density), heat: 0, floor: PAD.sea, wind: skirt.wind,
    });
  }
  for (let i = 0; i < veil.count; i++) {
    const side = i % 2 === 0 ? -1 : 1, reach = pick(random, veil.reach) * (side < 0 ? 1 : veil.right);
    puffs.push({
      from: [side * veil.at[0], veil.at[1], 0], way: [side * reach, reach * pick(random, veil.up), pick(random, veil.aside)], born: veil.from + i / veil.count * veil.over, life: pick(random, veil.life), drag: pick(random, veil.drag),
      rise: pick(random, veil.rise), size: [pick(random, veil.size), pick(random, veil.grown)], grow: pick(random, veil.grow), spin: pick(random, veil.spin), density: pick(random, veil.density), heat: 0, floor: PAD.sea, wind: veil.wind,
    });
  }
  for (let i = 0; i < spray.count; i++) {
    const spin = random() * Math.PI * 2, reach = pick(random, spray.reach), low = i % 2 === 0;
    puffs.push({
      from: low ? [(random() < 0.5 ? -1 : 1) * spray.edge[0], spray.edge[1], pick(random, spray.along)] : [Math.cos(spin) * spray.ring, PAD.table, Math.sin(spin) * spray.ring], way: [Math.cos(spin) * reach, pick(random, spray.up), Math.sin(spin) * reach], born: spray.from + i / spray.count * spray.over, life: pick(random, spray.life),
      drag: pick(random, spray.drag), rise: pick(random, spray.rise), size: [pick(random, spray.size), pick(random, spray.grown)], grow: spray.grow, spin: pick(random, spray.spin), density: pick(random, spray.density), heat: 0, floor: low ? PAD.sea : PAD.deck, wind: 1,
    });
  }
  return puffs.sort(nearFirst);
}

export function swayAt(metres: number): readonly [number, number] {
  let x = 0, z = 0;
  for (const [wave, turn, size] of PUFFS.trail.sway) {
    const at = metres / wave + turn, share = size * clamp(metres / PUFFS.trail.swayOver, 0, 1);
    x += Math.sin(at) * share;
    z += Math.cos(at * PUFFS.trail.swayTurn + turn) * share;
  }
  return [x, z];
}

export function planTrail(): readonly Puff[] {
  const random = seededRandom(PUFFS.seeds.trail), { trail } = PUFFS, puffs: Puff[] = [];
  let metres: number = trail.first;
  while (metres < CLIMB.most - trail.behind) {
    const high = clamp((metres - trail.near) / trail.farOver, 0, 1), at = flightAt(metres), aside = pick(random, trail.aside) * (1 + high * trail.wider), spin = random() * Math.PI * 2, [swayX, swayZ] = swayAt(metres);
    puffs.push({
      from: [at.x, PAD.base + at.y, at.z], way: [Math.cos(spin) * aside + swayX, pick(random, trail.up) + (swayX - swayZ) * trail.lean, Math.sin(spin) * aside + swayZ], born: clockAt(metres + trail.behind * (1 - high * trail.sooner)), life: pick(random, trail.life), drag: pick(random, trail.drag), rise: pick(random, trail.rise),
      size: [pick(random, trail.size) * (1 + high * (trail.high[0] - 1)), pick(random, trail.grown) * (1 + high * (trail.high[1] - 1))], grow: pick(random, trail.grow), spin: pick(random, trail.spin), density: pick(random, trail.density) * (1 - high * trail.thinner), heat: high > 0 ? 0 : trail.heat, floor: PAD.sea - trail.sunk,
      wind: trail.wind + at.y / trail.windPer,
    });
    metres += (trail.nearStep + (trail.farStep - trail.nearStep) * high) * pick(random, trail.uneven);
  }
  return puffs.reverse();
}

const VENTS: readonly { readonly from: Triple; readonly way: Triple; readonly puffs: number }[] = [
  { from: [-5.2, PAD.base + 47, 1], way: [-1, -0.3, 0.12], puffs: 18 },
  { from: [4.6, PAD.base + 19, 3.6], way: [-0.2, -0.75, 0.9], puffs: 14 },
  { from: [-3.2, PAD.base + 76, 4], way: [-1, -0.2, 0.3], puffs: 16 },
  { from: [-31, 39.6, -20], way: [-0.8, 0.3, 0.1], puffs: 14 },
  { from: [-14.6, 39.6, -23.4], way: [-0.9, 0.24, 0.1], puffs: 14 },
  { from: [-2, PAD.table - 1.4, 9], way: [-0.6, -0.1, 0.7], puffs: 16 },
];

export function planVapour(): readonly Puff[] {
  const random = seededRandom(PUFFS.seeds.vapour), { vapour } = PUFFS;
  return VENTS.flatMap((vent) => {
    const life = pick(random, vapour.life);
    return Array.from({ length: vent.puffs }, (_, i): Puff => {
      const reach = pick(random, vapour.reach), stray = pick(random, vapour.stray);
      return {
        from: vent.from, way: [vent.way[0] * reach, vent.way[1] * reach + stray, vent.way[2] * reach - stray], born: -(i + random() * vapour.loose) / vent.puffs * life, life, drag: pick(random, vapour.drag), rise: pick(random, vapour.rise),
        size: [pick(random, vapour.size), pick(random, vapour.grown)], grow: pick(random, vapour.grow), spin: pick(random, vapour.spin), density: pick(random, vapour.density), heat: 0, floor: PAD.sea - vapour.sunk, wind: pick(random, vapour.wind),
      };
    });
  }).sort(nearFirst);
}

export function planLanding(): readonly Puff[] {
  const random = seededRandom(PUFFS.seeds.landing), { landing } = PUFFS;
  return Array.from({ length: landing.count }, (_, i): Puff => {
    const share = (i / landing.count) ** landing.ease, spin = random() * Math.PI * 2, over = random() < landing.overEdge, reach = pick(random, landing.reach) * (over ? 1 : landing.inside) * (landing.further[0] + landing.further[1] * share);
    return {
      from: [Math.cos(spin) * landing.ring, PAD.deck + landing.above, Math.sin(spin) * landing.ring], way: [Math.cos(spin) * reach, reach * pick(random, landing.up), Math.sin(spin) * reach * landing.deep], born: LAUNCH_CLOCK.landAt - landing.ahead + share * landing.over, life: pick(random, landing.life), drag: pick(random, landing.drag),
      rise: pick(random, landing.rise), size: [pick(random, landing.size) * (1 + share * landing.late), pick(random, landing.grown)], grow: pick(random, landing.grow), spin: pick(random, landing.spin), density: pick(random, landing.density), heat: landing.heat, floor: over ? PAD.sea : PAD.deck - landing.above, wind: 1,
    };
  }).sort(nearFirst);
}
