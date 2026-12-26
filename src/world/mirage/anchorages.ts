import * as THREE from 'three';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { coarseLocator } from './ground-plan.ts';
import { HARBOUR, harbourPlace } from './harbour.ts';
import { portMatrix } from './port.ts';
import { besideLine, clearOfLine, seaLine } from './sea-line.ts';
import { depthAt } from './water.ts';

type Span = readonly [number, number];
type Spot = readonly [x: number, z: number];

export type BoatKind = 'fisher' | 'yacht' | 'launch' | 'dinghy';

export interface KindPlan {
  readonly scale: Span;
  readonly paints: readonly number[];
  readonly lamp: number;
  readonly half: number;
  readonly stern: number;
  readonly sway: number;
  readonly tender: number;
}

export const KINDS: Readonly<Record<BoatKind, KindPlan>> = {
  fisher: { scale: [0.6, 1.2], paints: [0, 1, 2, 3, 3, 4, 5, 6, 7], lamp: 0.75, half: 1.8, stern: 5.4, sway: 1, tender: 0 },
  yacht: { scale: [0.86, 1.3], paints: [8, 8, 8, 8, 9, 10, 0, 11], lamp: 0.8, half: 1.82, stern: 5.4, sway: 0.62, tender: 0.55 },
  launch: { scale: [0.84, 1.22], paints: [8, 8, 8, 9, 0], lamp: 0.6, half: 2.16, stern: 6.95, sway: 0.5, tender: 0.4 },
  dinghy: { scale: [0.95, 1.3], paints: [3, 4, 2, 6, 7, 1, 0], lamp: 0, half: 0.76, stern: 1.8, sway: 1.35, tender: 0 },
};

export interface Anchorage {
  readonly centre: Spot;
  readonly reach: Span;
  readonly turn: number;
  readonly apart: number;
  readonly boats: readonly (readonly BoatKind[])[];
}

const F: readonly BoatKind[] = ['fisher'], Y: readonly BoatKind[] = ['yacht'], L: readonly BoatKind[] = ['launch'], D: readonly BoatKind[] = ['dinghy'];

export const ANCHORAGES: readonly Anchorage[] = [
  { centre: [-322, -172], reach: [50, 27], turn: 0.5, apart: 17, boats: [['fisher', 'fisher', 'fisher'], ['fisher', 'fisher'], F, F, Y, F, D, D] },
  { centre: [-196, -92], reach: [74, 40], turn: -0.5, apart: 33, boats: [Y, L, Y, ['yacht', 'yacht'], Y] },
  { centre: [40, 142], reach: [26, 15], turn: 0.3, apart: 25, boats: [['yacht', 'yacht'], F] },
  { centre: [-184, 224], reach: [34, 11], turn: 0.05, apart: 17, boats: [['fisher', 'fisher'], F, D] },
  { centre: [-316, 196], reach: [24, 10], turn: 0.55, apart: 14, boats: [F, D, F] },
  { centre: [-238, 114], reach: [30, 13], turn: 0.2, apart: 19, boats: [L, F, D] },
  { centre: [-190, 352], reach: [46, 24], turn: 1.45, apart: 17, boats: [['fisher', 'fisher'], F, Y, F, ['fisher', 'yacht'], D] },
  { centre: [-98, 366], reach: [27, 15], turn: 0.4, apart: 21, boats: [Y, F, D] },
  { centre: [-62, -88], reach: [8, 8], turn: 0, apart: 40, boats: [F] },
  { centre: [112, 92], reach: [10, 10], turn: 0, apart: 40, boats: [Y] },
  { centre: [-28, 222], reach: [27, 13], turn: 0.1, apart: 17, boats: [['fisher', 'fisher'], F, D] },
];

export const MOORINGS = {
  wall: { lateral: [31, 226], every: 6.4, share: 0.7, gap: 1.2, swing: 0.07, kinds: ['fisher', 'fisher', 'yacht', 'fisher', 'fisher', 'launch', 'fisher', 'yacht'] },
  shore: { station: [2168, 2356], lateral: [-55, -49], every: 15.5, share: 0.72, kinds: ['fisher', 'dinghy', 'fisher', 'yacht', 'fisher', 'dinghy', 'fisher'], scale: [0.6, 0.88] },
  guides: [[SKY.splashes + 24, 38, 'fisher'], [SKY.splashes + 86, -39, 'yacht'], [SKY.splashes + 128, 37.5, 'fisher']],
} as const satisfies { readonly wall: object; readonly shore: object; readonly guides: readonly (readonly [number, number, BoatKind])[] };

export const ANCHORED = {
  seed: 8123,
  floats: { metres: 3, around: 9, checks: 8 },
  small: { metres: 1.6, around: 5, checks: 8 },
  road: 24,
  port: { from: -250, to: 190, sea: 80 },
  tries: 160,
  crowd: 0.62,
  wind: { yaw: -2.42, swing: 0.1, veer: 0.12, metres: [140, 190] },
  raft: { gap: 0.55, slip: 0.9, yaw: 0.02 },
} as const;

export interface FleetBoat {
  readonly kind: BoatKind;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly size: number;
  readonly paint: number;
  readonly lamp: boolean;
  readonly moored: boolean;
  readonly tender: boolean;
  readonly raft: number;
}

export function floats(shore: Uint8Array, x: number, z: number, kind: BoatKind = 'fisher'): boolean {
  const { metres, around, checks } = kind === 'dinghy' ? ANCHORED.small : ANCHORED.floats;
  if (depthAt(shore, x, z) < metres) return false;
  return Array.from({ length: checks }, (_, i) => i / checks * Math.PI * 2).every((turn) => depthAt(shore, x + Math.cos(turn) * around, z + Math.sin(turn) * around) >= metres);
}

type Outfit = Pick<FleetBoat, 'kind' | 'size' | 'paint' | 'lamp' | 'tender'>;

function outfit(random: Random, kind: BoatKind, scale: Span = KINDS[kind].scale): Outfit {
  const { paints, lamp, tender } = KINDS[kind];
  return { kind, size: between(random, ...scale), paint: paints[Math.floor(random() * paints.length)] ?? 0, lamp: random() < lamp, tender: random() < tender };
}

function atWall(track: Track, random: Random): FleetBoat[] {
  const { yaw, place } = harbourPlace(track), { lateral: [from, to], every, share, gap, swing, kinds } = MOORINGS.wall, front = HARBOUR.quay.back - HARBOUR.quay.deep / 2;
  return Array.from({ length: Math.floor((to - from) / every) + 1 }, (_, i) => {
    const boat = { ...outfit(random, kinds[i % kinds.length] ?? 'fisher'), tender: false }, [x, z] = place(from + i * every, front - gap - KINDS[boat.kind].stern * boat.size);
    return { ...boat, x, z, yaw: yaw + between(random, -swing, swing), moored: true, raft: -1 };
  }).filter(() => random() < share);
}

function atPort(): (x: number, z: number) => boolean {
  const inPort = portMatrix().invert(), place = new THREE.Vector3(), { from, to, sea } = ANCHORED.port;
  return (x, z) => {
    place.set(x, 0, z).applyMatrix4(inPort);
    return place.x >= from && place.x <= to && place.z <= sea;
  };
}

export function headingAt(x: number, z: number): number {
  const { yaw, veer, metres: [across, along] } = ANCHORED.wind;
  return yaw + veer * Math.sin(x / across + z / along);
}

export function planFleet(track: Track, shore: Uint8Array): FleetBoat[] {
  const random = seededRandom(ANCHORED.seed), locate = coarseLocator(track), line = seaLine(track), berth = atPort(), fleet = atWall(track, random), { swing } = ANCHORED.wind;
  let rafts = 0;
  const clear = (kind: BoatKind, x: number, z: number, apart: number): boolean => floats(shore, x, z, kind) && Math.abs(locate(x, z).lateral) >= ANCHORED.road && !berth(x, z) && clearOfLine(line, x, z) && fleet.every((other) => Math.hypot(other.x - x, other.z - z) >= apart);
  const anchor = (kinds: readonly BoatKind[], x: number, z: number, apart: number, scale?: Span): boolean => {
    const { gap, slip, yaw: turn } = ANCHORED.raft, yaw = headingAt(x, z) + between(random, -swing, swing), side = [Math.cos(yaw), -Math.sin(yaw)] as const, laid: FleetBoat[] = [];
    let out = 0;
    for (const kind of kinds) {
      const boat = outfit(random, kind, scale), half = KINDS[kind].half * boat.size, along = laid.length > 0 ? between(random, -slip, slip) : 0;
      if (laid.length > 0) out += half + gap;
      laid.push({ ...boat, tender: boat.tender && laid.length === 0, x: x + side[0] * out + Math.sin(yaw) * along, z: z + side[1] * out + Math.cos(yaw) * along, yaw: yaw + (laid.length > 0 ? between(random, -turn, turn) : 0), moored: false, raft: kinds.length > 1 ? rafts : -1 });
      out += half;
    }
    if (!laid.every((boat) => clear(boat.kind, boat.x, boat.z, apart))) return false;
    if (kinds.length > 1) rafts++;
    fleet.push(...laid);
    return true;
  };
  for (const [along, aside, kind] of MOORINGS.guides) {
    const { x, z } = besideLine(line, along, aside);
    anchor([kind], x, z, 0);
  }
  for (const { centre: [cx, cz], reach: [long, wide], turn, apart, boats } of ANCHORAGES) for (const kinds of boats) for (let tries = ANCHORED.tries; tries > 0; tries--) {
    const spin = random() * Math.PI * 2, out = random() ** ANCHORED.crowd, a = Math.cos(spin) * out * long, b = Math.sin(spin) * out * wide;
    if (anchor(kinds, cx + Math.cos(turn) * a - Math.sin(turn) * b, cz + Math.sin(turn) * a + Math.cos(turn) * b, apart)) break;
  }
  const { station: [from, to], lateral, every, share, kinds, scale } = MOORINGS.shore, at = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  for (let i = 0; from + i * every < to; i++) {
    const aside = between(random, ...lateral), kind = kinds[i % kinds.length] ?? 'fisher';
    frameAlong(track, from + i * every, at);
    if (random() < share) anchor([kind], at.x + at.nx * aside, at.z + at.nz * aside, 12, kind === 'dinghy' ? undefined : scale);
  }
  return fleet;
}
