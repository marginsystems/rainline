import { clamp } from '../math.ts';
import { exchange, type Knock, type RoadBody } from './car-contact.ts';
import { overlapOf, touchingMiddle } from './car-hull.ts';

export const LANDING = {
  highShare: 0.8,
  near: 0.05,
  deepest: 0.14,
  clear: 0.004,
  bounce: 0.18,
  mostSink: 12,
  fastest: 40,
  felt: 0.8,
  share: 0.8,
} as const;

export interface Lift {
  readonly y: number;
  readonly climb: number;
}

export interface Landing {
  readonly over: RoadBody;
  readonly lift: Lift | null;
  readonly knock: Knock | null;
}

export const roofOf = (body: RoadBody): number => body.low + body.hull.tall * LANDING.highShare;

export const heightGap = (a: RoadBody, b: RoadBody): number => Math.max(a.low - roofOf(b), b.low - roofOf(a));

export function climbOf(low: number, before: number | undefined, dt: number): number {
  const climb = before === undefined ? 0 : (low - before) / dt;
  return Math.abs(climb) > LANDING.fastest ? 0 : climb;
}

export function landOn(a: RoadBody, b: RoadBody, climbing: (body: RoadBody) => number): Landing | null {
  const gap = heightGap(a, b), found = gap > -LANDING.deepest && gap < LANDING.near ? overlapOf(a.hull, a, b.hull, b) : null;
  if (!found) return null;
  const [over, under] = a.low > b.low ? [a, b] : [b, a], sink = clamp(climbing(under) - climbing(over), 0, LANDING.mostSink);
  const { x, z } = touchingMiddle(a.hull, a, b.hull, b, { ...found, depth: 0 }), met = exchange(a, b, found, x, z), force = Math.max(met.force, gap < 0 && sink > LANDING.felt ? sink * LANDING.share : 0);
  return { over, lift: gap < 0 ? { y: roofOf(under) + LANDING.clear, climb: climbing(under) + sink * LANDING.bounce } : null, knock: force > 0 ? { ...met, force } : null };
}
