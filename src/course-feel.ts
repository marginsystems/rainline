import { clamp, mod, smoothstep } from '../sim/math.ts';
import { COURSE_METRES, roadLift, SPAN, STATION, WIDTH } from '../sim/mirage/course.ts';
import { nightShare, tunnelShelter } from '../sim/mirage/world.ts';
import { BARRIER } from './world/mirage/barrier.ts';
import { BRIDGE } from './world/mirage/bridge-plan.ts';
import { LAMPS } from './world/mirage/finish.ts';
import { NIGHT } from './world/mirage/night.ts';

export const COURSE_FEEL = {
  jointPanels: 4,
  longestStep: 24,
  axle: 1.32,
  carHalfWidth: 1,
  tower: { lateral: 11, size: 1 },
  bridgeLamp: 0.34,
  streetLamp: 0.4,
  gantry: 0.7,
  chevron: 0.26,
  steelFade: 3,
  seaFade: 40,
  seaHighShare: 0.45,
  highest: 18,
  rush: { reach: 2.6, tunnel: 0.42, rail: 0.7, open: 0 },
} as const;

export interface Mark {
  readonly station: number;
  readonly lateral: number;
  readonly size: number;
}

const row = (from: number, to: number, every: number, make: (station: number) => readonly Mark[]): Mark[] => {
  const marks: Mark[] = [];
  for (let station = from; station <= to; station += every) marks.push(...make(station));
  return marks;
};
const pair = (station: number, lateral: number, size: number): readonly Mark[] => [{ station, lateral, size }, { station, lateral: -lateral, size }];
const onDeck = (station: number): boolean => (station >= STATION.rampFrom && station < STATION.rampTo) || (station >= STATION.spanFrom && station < STATION.shoreFrom);

export const JOINTS: readonly number[] = row(BRIDGE.trussFrom, BRIDGE.trussTo, BRIDGE.panel * COURSE_FEEL.jointPanels, (station) => [{ station, lateral: 0, size: 1 }]).map(({ station }) => station).filter(onDeck);

export const PASSES: readonly Mark[] = [
  ...row(STATION.chevronsFrom, STATION.chevronsTo, BARRIER.chevron.every, (station) => [{ station, lateral: BARRIER.chevron.lateral, size: COURSE_FEEL.chevron }]),
  ...row(LAMPS.streetFrom, STATION.funnelFrom + 30, LAMPS.streetSpacing, (station) => (station < NIGHT.from ? [] : [{ station, lateral: NIGHT.lamp.lateral, size: COURSE_FEEL.streetLamp }])),
  ...NIGHT.gantries.flatMap((station) => pair(station, WIDTH.wall, COURSE_FEEL.gantry)),
  ...row(BRIDGE.lamps.from, BRIDGE.lamps.last, BRIDGE.lamps.every, (station) => pair(station, BRIDGE.lamps.lateral, COURSE_FEEL.bridgeLamp)),
  ...BRIDGE.towers.flatMap((station) => pair(station, COURSE_FEEL.tower.lateral, COURSE_FEEL.tower.size)),
].sort((a, b) => a.station - b.station);

export const MOUTHS: readonly number[] = [STATION.tunnelFrom, STATION.tunnelTo];

export function travelled(from: number, to: number): number {
  const metres = mod(to - from + COURSE_METRES / 2, COURSE_METRES) - COURSE_METRES / 2;
  return metres > 0 && metres <= COURSE_FEEL.longestStep ? metres : 0;
}

export function metresTo(station: number, mark: number): number {
  return mod(mark - station, COURSE_METRES);
}

export function crossed(marks: readonly number[], from: number, to: number): boolean {
  const metres = travelled(from, to);
  return metres > 0 && marks.some((mark) => {
    const away = metresTo(from, mark);
    return away > 0 && away <= metres;
  });
}

export interface CourseFeel {
  readonly wet: number;
  readonly steel: number;
  readonly sheltered: number;
  readonly sea: number;
  readonly left: number;
  readonly right: number;
}

function wallReach(station: number): number {
  if (station >= STATION.rampFrom && station < STATION.shoreFrom) return SPAN.halfWidth;
  return WIDTH.wall;
}

export function rushOf(gap: number, solid: number): number {
  return solid * Math.exp(-Math.max(0, gap) / COURSE_FEEL.rush.reach);
}

export function courseFeel(station: number, lateral: number): CourseFeel {
  const { rush, carHalfWidth, steelFade, seaFade, highest, seaHighShare } = COURSE_FEEL;
  const at = mod(station, COURSE_METRES), wet = nightShare(at), sheltered = tunnelShelter(at), wall = wallReach(at), deck = wall < WIDTH.wall;
  const steel = smoothstep(STATION.rampFrom - steelFade, STATION.rampFrom + steelFade, at) * (1 - smoothstep(STATION.shoreFrom - steelFade, STATION.shoreFrom + steelFade, at));
  const coast = Math.max(1 - smoothstep(STATION.tunnelFrom - seaFade, STATION.tunnelFrom, at), smoothstep(STATION.spanTo, STATION.shoreFrom, at));
  const solid = deck ? rush.rail : 1, base = rush.tunnel * sheltered;
  return {
    wet, steel, sheltered,
    sea: coast * (1 - (1 - seaHighShare) * clamp(roadLift(at) / highest, 0, 1)),
    left: Math.min(1, base + rushOf(wall - lateral - carHalfWidth, solid)),
    right: Math.min(1, base + rushOf(wall + lateral - carHalfWidth, solid)),
  };
}
