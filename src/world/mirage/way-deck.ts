import { clamp, lerp } from '../../../sim/math.ts';
import { WIDTH } from '../../../sim/mirage/course.ts';
import { createWays, DECK_HALF, SKY, type Ways } from '../../../sim/mirage/sky-way.ts';
import { railOffset } from '../../../sim/relief.ts';
import { frameAlong, locate, sampleAt, type Track, type TrackFrame, type TrackLocation } from '../../../sim/track.ts';
import type { Triple } from './solid.ts';

export const DECK = {
  road: 12.5,
  ledge: 1.05,
  least: 0.3,
  metres: 9.4,
  row: 1.5,
  scan: 0.5,
  short: 0.002,
  open: 60,
  meets: 0.22,
  street: { until: 1284, kerb: 15.5 },
  starts: 1254.6,
  crossing: { from: 2121.5, until: 2276.2, lateral: [-13.75, -10.5] },
  bare: { from: 2094, until: 2296, beside: 0.35, under: 14, verge: -12.9 },
} as const;

export interface AsphaltEdge {
  readonly lateral: number;
  readonly straight: number;
}

export interface DeckRow {
  readonly along: number;
  readonly left: number;
  readonly right: number;
  readonly bend: number;
  readonly rails: readonly [left: number, right: number];
  readonly edge: AsphaltEdge | null;
}

export interface DeckSection {
  readonly from: number;
  readonly to: number;
  readonly main: number;
  readonly rows: readonly DeckRow[];
}

const known = new WeakMap<Track, Ways>();

export function waysOf(track: Track): Ways {
  const ways = known.get(track) ?? createWays(track);
  known.set(track, ways);
  return ways;
}

const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

export const floorAt = ({ relief }: Track, along: number, lateral: number): number => relief?.height(along, lateral, 0) ?? 0;

export function spotOn(track: Track, along: number, lateral: number, above = 0): Triple {
  const { x, z, nx, nz } = frameAlong(track, along, frame);
  return [x + nx * lateral, floorAt(track, along, lateral) + above, z + nz * lateral];
}

export function acrossOn(track: Track, along: number): Triple {
  const { nx, nz } = frameAlong(track, along, frame);
  return [nx, 0, nz];
}

export function alongOn(track: Track, along: number): Triple {
  const { tx, tz } = frameAlong(track, along, frame);
  return [tx, 0, tz];
}

export function climbOn(track: Track, along: number, lateral = 0, from = -Infinity, to = Infinity): number {
  const low = Math.max(from, along - DECK.scan), high = Math.min(to, along + DECK.scan);
  return high > low ? (floorAt(track, high, lateral) - floorAt(track, low, lateral)) / (high - low) : 0;
}

export function besideMain(main: Track, along: number, lateral: number): { readonly station: number; readonly lateral: number } {
  const { sky } = waysOf(main), { x, z, nx, nz } = frameAlong(sky.track, along, frame), found = locate(main, x + nx * lateral, z + nz * lateral, Math.round(sky.toMain(along) / main.spacing));
  return { station: found.progress, lateral: found.lateral };
}

export function acrossTo(main: Track, along: number, lateral: number): number {
  const beside = waysOf(main).aside(along);
  let at = lateral - (Number.isFinite(beside) ? beside : besideMain(main, along, 0).lateral);
  for (let round = 0; round < 10; round++) at += lateral - besideMain(main, along, at).lateral;
  return at;
}

export function edgeOn(main: Track, along: number, lateral: number): AsphaltEdge | null {
  const { sky, aside } = waysOf(main);
  if (!Number.isFinite(aside(along))) return null;
  const { tx, tz } = frameAlong(sky.track, along, { ...frame }), beside = frameAlong(main, sky.toMain(along), { ...frame });
  return { lateral: acrossTo(main, along, lateral), straight: tx * beside.tx + tz * beside.tz };
}

export function railOn(main: Track, along: number, side: 1 | -1): number {
  const { track } = waysOf(main).sky;
  return track.relief ? railOffset(track, track.relief, along, side) : DECK_HALF;
}

export function rampRow(main: Track, along: number): DeckRow {
  const ways = waysOf(main), street = ways.sky.toMain(along) < DECK.street.until + DECK.short / 2, rails = [railOn(main, along, 1), railOn(main, along, -1)] as const, left = rails[0] + DECK.ledge, free = -(rails[1] + DECK.ledge);
  const edge = edgeOn(main, along, street ? DECK.street.kerb : DECK.road), right = edge === null ? free : along < SKY.nose ? edge.lateral : Math.max(free, edge.lateral);
  return { along, left, right, rails, bend: left, edge };
}

export function slipRow(main: Track, along: number): DeckRow {
  const rails = [DECK_HALF, railOn(main, along, -1)] as const, right = -(rails[1] + DECK.ledge), left = DECK_HALF + DECK.ledge, edge = edgeOn(main, along, -DECK.road);
  if (edge === null) return { along, left, right, rails, bend: left, edge };
  if (along < SKY.closes) return { along, left: Math.min(left, edge.lateral), right, rails, bend: Math.min(left, edge.lateral), edge };
  return { along, left: edge.lateral, right, rails: [DECK.open, rails[1]], bend: clamp(-WIDTH.wall - waysOf(main).aside(along), right, edge.lateral), edge };
}

function firstWhere(from: number, to: number, holds: (along: number) => boolean): number {
  for (let along = from; along < to; along += DECK.scan) if (holds(along)) return along;
  return to;
}

export const rampFrom = (main: Track): number => waysOf(main).sky.fromMain(DECK.starts);

export const slipTo = (main: Track): number => firstWhere(SKY.merges - 40, SKY.merges + 30, (along) => -besideMain(main, along, -railOn(main, along, -1)).lateral < DECK.road + DECK.meets);

export function sectionsOf(main: Track, from: number, to: number, rowOf: (main: Track, along: number) => DeckRow): DeckSection[] {
  const { sky } = waysOf(main), count = Math.max(1, Math.round((to - from) / DECK.metres)), long = (to - from) / count, rows = Math.ceil(long / DECK.row);
  return Array.from({ length: count }, (_, i) => {
    const start = from + i * long;
    return { from: start, to: start + long, main: sky.toMain(start), rows: Array.from({ length: rows + 1 }, (_row, k) => rowOf(main, lerp(start, start + long, k / rows))) };
  });
}

export function rampSections(main: Track): DeckSection[] {
  const { sky } = waysOf(main), shore = sky.fromMain(DECK.street.until);
  return [...sectionsOf(main, rampFrom(main), shore, rampRow), ...sectionsOf(main, shore + DECK.short, SKY.leaps - DECK.short, rampRow)];
}

export const slipSections = (main: Track): DeckSection[] => [...sectionsOf(main, SKY.slipFrom + DECK.short, SKY.closes - DECK.short, slipRow), ...sectionsOf(main, SKY.closes, slipTo(main), slipRow)];

export function underDeck(main: Track, x: number, y: number, z: number, crown: number): boolean {
  const { crossing, bare: { from, until, beside, under, verge } } = DECK, { sky, bridge } = waysOf(main), start = sampleAt(sky.track, Math.round(from / sky.track.spacing)), end = sampleAt(sky.track, Math.round(until / sky.track.spacing));
  if (Math.hypot(x - (start.x + end.x) / 2, z - (start.z + end.z) / 2) > until - from) return false;
  const { progress, lateral } = nearestOn(sky.track, x, z, from - 20, until + 20);
  if (progress < from || progress > until) return false;
  const road = nearestOn(bridge.track, x, z, sky.toMain(from) - 20, sky.toMain(until) + 20);
  if (road.progress > crossing.from && road.progress < crossing.until && road.lateral > crossing.lateral[0] && road.lateral < crossing.lateral[1]) return true;
  if (road.lateral > verge) return false;
  const { left, right } = slipRow(main, Math.min(progress, slipTo(main))), room = beside + crown;
  return lateral < left + room && lateral > right - room && y > floorAt(sky.track, progress, lateral) - under;
}

export function nearestOn(track: Track, x: number, z: number, from: number, to: number): TrackLocation {
  let best = Infinity, near = from;
  for (let at = from; at <= to; at += 12) {
    const { x: sx, z: sz } = sampleAt(track, Math.round(at / track.spacing)), away = Math.hypot(x - sx, z - sz);
    if (away < best) [best, near] = [away, at];
  }
  return locate(track, x, z, Math.round(near / track.spacing));
}
