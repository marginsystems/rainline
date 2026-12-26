import { clamp, lerp, mod, smoothstep, wrapAngle } from '../math.ts';
import { railOffset, type Rail, type Relief, type Sides } from '../relief.ts';
import { surfaceHeight } from '../track-surface.ts';
import { buildTrack, frameAlong, locate, type Track } from '../track.ts';
import { COURSE_RELIEF, MIRAGE_COAST, SPAN, VOID, WIDTH } from './course.ts';
import { SWELL } from './swell.ts';

export const SKY_LINE = {
  leaves: 1217,
  joins: 2274.79,
  metres: 1067,
  bends: [0.3698, 0.3719, 0.372, -0.2071, -0.8215, -0.808, -0.8085, -0.8163, -0.2685, 0.7891, 0.8026, 0.5051, 0.5021, -0.5043, -0.5308, -0.3375, -0.2974, -0.3056, -0.2973, -0.2933, -0.2971],
  bendPer: 100,
  pointMetres: 5,
} as const;

export const SEA_LEVEL = -7;
export const DECK_HALF = SPAN.halfWidth;

export const SKY = {
  parts: 1262,
  nose: 1314,
  climbs: 1337,
  leaps: 1415,
  crosses: 1671,
  dives: 1690,
  splashes: 1790,
  slipFrom: 1996,
  wheels: 2024,
  closes: 2136,
  merges: 2272,
} as const;

export const SKY_RAMP = { height: 8.5, bend: 1.7 } as const;
const SEARCH = { rounds: 30, nearest: 0.1 } as const;
export const SLIP = { foot: -8.6, ease: 0.22 } as const;
export const GORE = { lane: 8.9, wide: DECK_HALF + 0.5, half: [0.15, 0.5], soft: 1.5, softMetres: 26, early: 4, meets: 1320.9 } as const;
export const ASPHALT = { from: 1208, eases: 16 } as const;
export const CHANNEL = { air: 26, sea: 24, opens: 46, funnel: 84, foot: DECK_HALF - 0.4 } as const;
export const FLIGHT_PATH = [[SKY.leaps, SKY_RAMP.height], [1455, 17], [1520, 26.4], [1600, 27.5], [1655, 25], [1700, 16.5], [1745, 4.2], [SKY.splashes, SEA_LEVEL + 0.3]] as const;
const RAIL_STEP = 3, MERGE_FADE = 24, SPLASH_EASE = 0.35, OVERLAP = 40, JOINT = 26;

export type WayName = 'bridge' | 'sky';

export interface Way {
  readonly name: WayName;
  readonly track: Track;
  toMain(along: number): number;
  fromMain(station: number): number;
}

export interface Gore {
  readonly station: number;
  readonly at: number;
  readonly half: number;
}

export interface Ways {
  readonly bridge: Way;
  readonly sky: Way;
  gore(along: number): Gore;
  aside(along: number): number;
}

export const overFork = (along: number): boolean => along >= SKY.parts - GORE.early && along < SKY.nose;
export const inFlight = (along: number): boolean => along >= SKY.leaps && along < SKY.splashes;
export const atSea = (along: number): boolean => along >= SKY.splashes && along < SKY.wheels;

export const rampHeight = (along: number): number => SKY_RAMP.height * clamp((along - SKY.climbs) / (SKY.leaps - SKY.climbs), 0, 1) ** SKY_RAMP.bend;

export function flightHeight(along: number): number {
  const last = FLIGHT_PATH.length - 1;
  for (let i = 0; i < last; i++) {
    const a = FLIGHT_PATH[i], b = FLIGHT_PATH[i + 1];
    if (!a || !b || along > b[0]) continue;
    const before = FLIGHT_PATH[Math.max(0, i - 1)] ?? a, after = FLIGHT_PATH[Math.min(last, i + 2)] ?? b, span = b[0] - a[0], t = clamp((along - a[0]) / span, 0, 1);
    const from = (i === 0 ? SKY_RAMP.height * SKY_RAMP.bend / (SKY.leaps - SKY.climbs) : (b[1] - before[1]) / (b[0] - before[0])) * span;
    const to = i + 1 === last ? (b[1] - a[1]) * SPLASH_EASE : (after[1] - a[1]) / (after[0] - a[0]) * span, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * from + (-2 * t3 + 3 * t2) * b[1] + (t3 - t2) * to;
  }
  return SEA_LEVEL;
}

export function channelHalf(along: number): number {
  const { air, sea, opens, funnel, foot } = CHANNEL, wide = lerp(air, sea, smoothstep(SKY.dives, SKY.splashes, along));
  return lerp(lerp(DECK_HALF, wide, smoothstep(SKY.leaps, SKY.leaps + opens, along)), foot, smoothstep(SKY.slipFrom - funnel, SKY.slipFrom, along));
}

interface Spot {
  readonly x: number;
  readonly z: number;
}

function walkLine(main: Track): readonly Spot[] {
  const { leaves, joins, metres, bends, bendPer } = SKY_LINE, blank = () => ({ x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), from = frameAlong(main, leaves, blank()), to = frameAlong(main, joins, blank());
  const steps = Math.round(metres), step = metres / steps, knots = bends.length + 1;
  const run = (turned: number): Spot[] => {
    const places: Spot[] = [];
    let { x, z } = from, facing = Math.atan2(from.tx, from.tz);
    for (let i = 0; i <= steps; i++) {
      places.push({ x, z });
      const at = i / steps * knots, knot = Math.floor(at);
      facing += lerp(knot === 0 ? 0 : bends[knot - 1] ?? 0, bends[knot] ?? 0, at - knot) / bendPer * step + turned / steps;
      x += Math.sin(facing) * step;
      z += Math.cos(facing) * step;
    }
    return places;
  };
  const trial = run(0), last = trial[steps], before = trial[steps - 1];
  if (!last || !before) return trial;
  const places = run(wrapAngle(Math.atan2(to.tx, to.tz) - Math.atan2(last.x - before.x, last.z - before.z))), end = places[steps] ?? last;
  return places.map(({ x, z }, i) => ({ x: x + (to.x - end.x) * i / steps, z: z + (to.z - end.z) * i / steps }));
}

function skyPoints(main: Track): (readonly [number, number])[] {
  const { leaves, joins, metres, pointMetres } = SKY_LINE, line = walkLine(main), frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, points: (readonly [number, number])[] = [];
  const shared = (from: number, to: number): void => {
    const count = Math.round((to - from) / pointMetres);
    for (let i = 0; i < count; i++) {
      frameAlong(main, lerp(from, to, i / count), frame);
      points.push([frame.x, frame.z]);
    }
  };
  shared(0, leaves);
  const count = Math.round(metres / pointMetres);
  for (let i = 0; i < count; i++) {
    const at = i / count * (line.length - 1), a = line[Math.floor(at)], b = line[Math.ceil(at)], share = at - Math.floor(at);
    if (a && b) points.push([lerp(a.x, b.x, share), lerp(a.z, b.z, share)]);
  }
  shared(joins, main.length);
  return points;
}

function railsOver(from: number, to: number, offset: (along: number) => number): readonly Rail[] {
  const count = Math.ceil((to - from) / RAIL_STEP);
  return Array.from({ length: count + 1 }, (_, i) => {
    const station = lerp(from, to, i / count);
    return { station, offset: offset(station) };
  });
}

export function createWays(main: Track): Ways {
  const { leaves, joins } = SKY_LINE, { parts, nose, climbs, leaps, slipFrom, closes, merges } = SKY, closesNear = joins - (merges - closes);
  const line = buildTrack({ ...MIRAGE_COAST, points: skyPoints(main) }), longer = line.length - main.length, returns = joins + longer, last = line.samples.length;
  let near = Math.round(leaves / main.spacing);
  const besides = line.samples.map((sample) => {
    if (sample.s <= leaves) return { station: sample.s, lateral: 0 };
    if (sample.s >= returns) return { station: sample.s - longer, lateral: 0 };
    if (sample.s > climbs + OVERLAP && sample.s < closes - OVERLAP) {
      near = Math.round((closesNear - OVERLAP) / main.spacing);
      return null;
    }
    const spot = locate(main, sample.x, sample.z, near);
    near = spot.index;
    return { station: spot.progress, lateral: spot.lateral };
  });
  const beside = (along: number): { readonly station: number; readonly lateral: number } | null => {
    const at = along / line.spacing, i = Math.floor(at), a = besides[mod(i, last)], b = besides[mod(i + 1, last)];
    return a && b ? { station: lerp(a.station, b.station, at - i), lateral: lerp(a.lateral, b.lateral, at - i) } : null;
  };
  const noseMain = beside(nose)?.station ?? nose, closesMain = beside(closes)?.station ?? closes - longer;
  const toMain = (along: number): number => {
    if (along <= leaves) return along;
    if (along >= returns) return along - longer;
    if (along > nose && along < closes) return lerp(noseMain, closesMain, (along - nose) / (closes - nose));
    return beside(along)?.station ?? along;
  };
  const fromMain = (station: number): number => {
    if (station <= leaves) return station;
    if (station >= joins) return station + longer;
    if (station > noseMain && station < closesMain) return lerp(nose, closes, (station - noseMain) / (closesMain - noseMain));
    let low: number = station <= noseMain ? leaves : closes, high: number = station <= noseMain ? nose : returns;
    for (let round = 0; round < SEARCH.rounds; round++) {
      const middle = (low + high) / 2;
      if (toMain(middle) < station) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  };
  const aside = (along: number): number => beside(along)?.lateral ?? Number.POSITIVE_INFINITY;
  const lane = (along: number): number => lerp(GORE.lane, GORE.wide, smoothstep(parts, nose, along));
  const goreHalf = (along: number): number => lerp(GORE.half[0], GORE.half[1], clamp((along - parts) / (nose - parts), 0, 1));
  const soft = (along: number): number => GORE.soft * (1 - smoothstep(parts, parts + GORE.softMetres, along));
  const gore = (along: number): Gore => ({ station: toMain(along), at: aside(along) - lane(along), half: goreHalf(along) });
  const paved = (station: number, lateral: number): boolean => (station >= ASPHALT.from && station < noseMain) || (lateral < 0 && station >= closesMain && station < SWELL.to);
  const pavedAlong = (along: number, lateral: number): boolean => {
    if (along <= leaves || along >= returns) return paved(toMain(along), lateral);
    return along < closes ? along < leaps || along >= slipFrom : aside(along) + lateral <= WIDTH.road + WIDTH.kerb;
  };
  const metMain = merges + MERGE_FADE - longer, within = (station: number, from: number, to: number): number => smoothstep(from - ASPHALT.eases, from, station) * (1 - smoothstep(to, to + ASPHALT.eases, station));
  const kerb = (station: number, lateral: number): number => 1 - (lateral > 0 ? within(station, ASPHALT.from, noseMain) : within(station, closesMain, metMain));
  const road = main.relief ?? COURSE_RELIEF, roadHeight = (station: number, lateral: number, flat: number): number => road.height(station, lateral, flat > 0 ? flat * kerb(station, lateral) : flat);
  const mainHeight = (station: number, lateral: number): number => roadHeight(station, lateral, surfaceHeight(main, lateral));
  const landing = mainHeight(closesMain, 0);
  const joined = (along: number, lateral: number): number => {
    const at = beside(along), a = beside(along - 1), b = beside(along + 1);
    if (!at || !a || !b) return landing;
    const slope = (b.lateral - a.lateral) / Math.max(b.station - a.station, SEARCH.nearest), size = Math.hypot(1, slope);
    return mainHeight(at.station - lateral * slope / size, at.lateral + lateral / size);
  };
  const slipHeight = (along: number): number => {
    const t = clamp((along - slipFrom) / (closes - slipFrom), 0, 1), { foot, ease } = SLIP;
    const eased = t < ease ? t * t / (2 * ease) : t > 1 - ease ? 1 - ease - (1 - t) * (1 - t) / (2 * ease) : t - ease / 2;
    return lerp(foot, landing, eased / (1 - ease));
  };
  function height(along: number, lateral: number, flat: number): number {
    if (along <= leaves || along >= returns) return roadHeight(toMain(along), lateral, flat);
    if (along < climbs) return 0;
    if (along < leaps) return rampHeight(along);
    if (along < slipFrom) return VOID;
    if (along < closes) return slipHeight(along) + (along > closes - JOINT ? smoothstep(closes - JOINT, closes, along) * (joined(closes, lateral) - landing) : 0);
    return joined(along, lateral);
  }
  const base = (along: number): number => {
    if (along <= leaves || along >= closes) return road.base(toMain(along));
    return along < climbs ? 0 : along < leaps ? rampHeight(along) : along < slipFrom ? SEA_LEVEL : slipHeight(along);
  };
  const reach = (along: number): number => (along > leaps && along < slipFrom ? channelHalf(along) : DECK_HALF);
  const shore = (along: number): number => lerp(-aside(closes) + DECK_HALF, WIDTH.wall, smoothstep(closes, merges + MERGE_FADE, along));
  const divided = railsOver(parts, nose, soft).map(({ station: along, offset }): Rail => {
    const { x, z, nx, nz } = frameAlong(main, toMain(along), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), { at, half } = gore(along);
    const spot = locate(line, x + nx * (at + half), z + nz * (at + half), Math.round(along / line.spacing));
    return { station: spot.progress, offset: offset - spot.lateral };
  });
  const onward = (runs: Sides['left'] = []): Sides['left'] => runs.map((run) => run.map(({ station, offset }) => ({ station: fromMain(station), offset })));
  const sides: Sides = {
    left: [
      [...railsOver(leaves, climbs, (along) => Math.max(DECK_HALF, WIDTH.wall - aside(along))), ...railsOver(climbs, closes, reach), ...railsOver(closes, merges + MERGE_FADE, (along) => WIDTH.wall - aside(along))],
      ...onward(road.sides?.left),
    ],
    right: [
      [...divided, ...railsOver(nose, closes, reach), ...railsOver(closes, merges + MERGE_FADE, (along) => shore(along) + aside(along))],
      ...onward(road.sides?.right),
    ],
  };
  const inMain = (rails: readonly Rail[]): readonly Rail[] => rails.map(({ station, offset }) => ({ station: toMain(station), offset }));
  const split: Sides = {
    left: [inMain(railsOver(parts, nose, (along) => Math.min(gore(along).at - goreHalf(along) + soft(along), railOffset(main, COURSE_RELIEF, toMain(along))))).concat({ station: GORE.meets, offset: railOffset(main, COURSE_RELIEF, GORE.meets) }), ...(road.sides?.left ?? [])],
    right: [inMain(railsOver(closes, merges + MERGE_FADE, shore)), ...(road.sides?.right ?? [])],
  };
  const bank = road.bank && ((along: number, lateral: number): number => (along <= leaves || along >= returns ? road.bank?.(toMain(along), lateral) ?? 0 : 0));
  const relief: Relief = { ...road, rails: [], sides, gentle: [parts, leaps], snug: [parts, merges], jumps: [], rescues: [], height, base, paved: pavedAlong, ...(bank ? { bank } : {}) };
  return {
    gore, aside,
    bridge: { name: 'bridge', track: { ...main, relief: { ...road, sides: split, gentle: [parts, GORE.meets], snug: [parts, GORE.meets], height: roadHeight, paved } }, toMain: (along) => along, fromMain: (station) => station },
    sky: { name: 'sky', track: { ...line, relief, carried: [leaps, SKY.wheels] }, toMain, fromMain },
  };
}
