import { lerp, smoothstep } from '../../sim/math.ts';
import type { CraftParts } from '../../sim/mirage/craft.ts';
import { CRAFT_NODES, ease, fresh, MATRIX, ownShare, settled, shift, still, turn, write, type Beat, type Point } from './craft-pose.ts';

type Flat = readonly [number, number];
export type LidOutline = readonly [Flat, Flat, Flat, Flat];

export const LIDS = {
  sill: { outline: [[-0.87, 0.5], [0.86, 0.5], [0.92, 0.16], [-0.91, 0.16]], depth: [0.7, 1.2], relief: 0.05, open: 142, rest: 78, over: 0.03, up: [0.05, 0.19], down: [0.47, 0.62] },
  leafIn: { outline: [[0.54, -1.06], [0.54, -1.8], [0.688, -1.8], [0.728, -1.06]], depth: [0.84, 1.2], relief: 0.02, open: 82, over: 0.03, up: [0, 0.1], back: [0.27, 0.4], aside: 0.036, above: 0.012 },
  leafOut: { outline: [[0.84, -1.06], [0.84, -1.8], [0.688, -1.8], [0.728, -1.06]], depth: [0.84, 1.2], relief: 0.02, open: 78, over: 0.03, up: [0.012, 0.112], back: [0.28, 0.41], aside: 0.036, above: 0.012 },
  visor: { outline: [[-0.345, 0.785], [0.345, 0.785], [0.345, 0.5], [-0.345, 0.5]], depth: [1.75, 2.4], relief: 0.026, open: 107, over: 0.03, up: [0, 0.17] },
  tailDoor: { outline: [[0.345, 0.5], [0.345, 0.25], [0, 0.25], [0, 0.5]], depth: [1.75, 2.4], relief: 0.026, open: 166, over: 0.012, up: [0.07, 0.27], push: 0.042, out: [0.02, 0.1] },
  clear: 0.002,
  seat: { turn: 1, lift: 0.001 },
  raised: 0.005,
  laid: 0.4,
  taut: { by: [0, 0.3], least: 0.001 },
} as const;

export const LID_PACK = { file: 'models/craft-lids.bin', metresPerUnit: 1 / 10000, shade: 32767, tone: 1000, rough: 255, taut: { name: 'taut', way: 32767, was: 127 } } as const;

export interface LidFrame {
  readonly at: Point;
  readonly x: Point;
  readonly y: Point;
  readonly z: Point;
}

export interface LidNote {
  readonly cars: Readonly<Record<string, { readonly frames: Readonly<Record<string, LidFrame>>; readonly finishes: readonly string[]; readonly taut?: boolean }>>;
}

const KINDS = { Sill: 'wings', LeafIn: 'tail', LeafOut: 'tail', Visor: 'jet', TailDoor: 'jet' } as const satisfies Readonly<Record<string, keyof CraftParts>>;

type Kind = keyof typeof KINDS;
type Side = -1 | 0 | 1;

interface Lid {
  readonly name: string;
  readonly kind: Kind;
  readonly side: Side;
}

const LEFT = 1, RIGHT = -1;
export const LID_LIST: readonly Lid[] = [
  { name: 'SillL', kind: 'Sill', side: LEFT }, { name: 'SillR', kind: 'Sill', side: RIGHT },
  { name: 'LeafInL', kind: 'LeafIn', side: LEFT }, { name: 'LeafInR', kind: 'LeafIn', side: RIGHT }, { name: 'LeafOutL', kind: 'LeafOut', side: LEFT }, { name: 'LeafOutR', kind: 'LeafOut', side: RIGHT },
  { name: 'Visor', kind: 'Visor', side: 0 }, { name: 'TailDoorL', kind: 'TailDoor', side: LEFT }, { name: 'TailDoorR', kind: 'TailDoor', side: RIGHT },
];

export const openingOf = (lid: string): string => `${lid}Opening`;
export const LID_NODES: readonly string[] = [...LID_LIST.map(({ name }) => name), ...LID_LIST.map(({ name }) => openingOf(name))];
export const TAUT_SLOT = CRAFT_NODES.length + LID_NODES.length, KIT_SLOTS = TAUT_SLOT + 1;
export const lidSlot = (name: string): number => CRAFT_NODES.length + LID_NODES.indexOf(name);

interface Motion {
  turn: number;
  lift: number;
  slide: number;
  open: number;
}

const motion: Motion = { turn: 0, lift: 0, slide: 0, open: 0 }, held = fresh();

const opened = (share: number, up: Beat, over: number): number => settled(share, up, over);

function moveLeaf(share: number, { open, over, up, back, aside, above }: typeof LIDS.leafIn | typeof LIDS.leafOut): void {
  const laid = ease(share, back), out = opened(share, up, over);
  motion.turn = open * out * (1 - laid);
  motion.open = out * lerp(1, LIDS.laid, laid);
  motion.lift = above * laid;
  motion.slide = -aside * laid;
}

const RADIAN = Math.PI / 180, leanOf = ({ y }: LidFrame): number => Math.asin(y[1]) / RADIAN;

export function moveLid(kind: Kind, share: number, lean = 0): Readonly<Motion> {
  const { sill, leafIn, leafOut, visor, tailDoor, clear } = LIDS;
  motion.lift = motion.slide = 0;
  switch (kind) {
    case 'Sill':
      motion.open = opened(share, sill.up, sill.over);
      motion.turn = (sill.open - lean) * motion.open - (sill.open - sill.rest) * ease(share, sill.down);
      break;
    case 'LeafIn':
      moveLeaf(share, leafIn);
      break;
    case 'LeafOut':
      moveLeaf(share, leafOut);
      break;
    case 'Visor':
      motion.open = opened(share, visor.up, visor.over);
      motion.turn = (visor.open - lean) * motion.open;
      break;
    case 'TailDoor':
      motion.open = ease(share, tailDoor.out);
      motion.turn = tailDoor.open * opened(share, tailDoor.up, tailDoor.over);
      motion.lift = tailDoor.push * motion.open;
      break;
  }
  motion.lift += clear;
  return motion;
}

export const HOW_OPEN = 3;
const seated = ({ turn: angle, lift }: Readonly<Motion>): boolean => Math.abs(angle) < LIDS.seat.turn && lift < LIDS.clear + LIDS.seat.lift;

export const tautAt = ({ wheels, tail, wings, jet, hull }: CraftParts): number => smoothstep(...LIDS.taut.by, Math.max(wheels, tail, wings, jet, hull));

export function poseLids(parts: CraftParts, frames: ReadonlyMap<string, LidFrame>, into: Float32Array): void {
  const taut = tautAt(parts);
  into.fill(0, CRAFT_NODES.length * MATRIX, KIT_SLOTS * MATRIX);
  if (taut > LIDS.taut.least) {
    write(into, TAUT_SLOT, still(held), false);
    into[TAUT_SLOT * MATRIX + HOW_OPEN] = taut;
  }
  LID_LIST.forEach(({ name, kind, side }, i) => {
    const frame = frames.get(name);
    if (!frame) return;
    const moved = moveLid(kind, ownShare(parts[KINDS[kind]], side), kind === 'Sill' || kind === 'Visor' ? leanOf(frame) : 0), slot = CRAFT_NODES.length + i, opening = slot + LID_LIST.length;
    if (seated(moved)) return;
    const { turn: angle, lift, slide } = moved, open = Math.min(moved.open, 1), raised = LIDS.raised * open, { at, x, y, z } = frame;
    shift(turn(still(held), at, x, -angle * RADIAN), y[0] * lift + z[0] * slide, y[1] * lift + z[1] * slide, y[2] * lift + z[2] * slide);
    write(into, slot, held, false);
    write(into, opening, shift(still(held), y[0] * raised, y[1] * raised, y[2] * raised), false);
    into[opening * MATRIX + HOW_OPEN] = open;
  });
}
