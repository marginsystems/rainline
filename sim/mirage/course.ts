import { smoothstep } from '../math.ts';
import type { Relief } from '../relief.ts';
import { bend, circuitPoints, straight, type CircuitSection, type TrackLayout } from '../track.ts';

const SECTIONS: readonly CircuitSection[] = [
  straight(114.65), bend(260, 24), straight(25.4), bend(130, 44), straight(58.72),
  bend(230, -52), straight(195.36),
  bend(125, 92), straight(42.17), bend(130, 78),
  straight(599.82), bend(170, 74), straight(235.92), bend(170, 100), straight(14.65),
];

export const STATION = {
  crests: [72, 2078],
  chevronsFrom: 252,
  chevronsTo: 356,
  tunnelFrom: 384,
  tunnelTo: 640,
  plateFrom: 676,
  plateTo: 816,
  funnelFrom: 1288,
  rampFrom: 1370,
  rampTo: 1408,
  roofFrom: 1462,
  roofTo: 1728,
  shoreFrom: 1770,
} as const;

export const WIDTH = { road: 10, kerb: 0.6, wall: 12.4 } as const;
export const CREST = { height: 0.62, metres: 25 } as const;
export const CLIMBS = [[1840, 0], [2045, 11], [2168, 5.5], [2375, 18], [2520, 9], [2620, 9], [2746, 3.5], [2896, 14], [2992, 13], [3200, 0]] as const;
export const COURSE_METRES = 2595.64;
export const TUNNEL_FALL = [CLIMBS[8][0], CLIMBS[9][0]] as const;
export const RAMP = { height: 2.9, halfWidth: 4.3 } as const;
export const ROOF = { height: 4.3, halfWidth: 2.75, lip: 0.55, lipMetres: 9 } as const;
export const JUMP = { trainMetres: 122, shoreMetres: 86, trainClimb: 8, shoreClimb: 3.6, gravityScale: [0.3, 2.2] } as const;
export const VOID = -60;

export function roadLift(station: number): number {
  const first = CLIMBS[0], unrolled = station < first[0] ? station + COURSE_METRES : station;
  for (let i = 1; i < CLIMBS.length; i++) {
    const a = CLIMBS[i - 1], b = CLIMBS[i];
    if (a && b && unrolled >= a[0] && unrolled < b[0]) return a[1] + (b[1] - a[1]) * smoothstep(a[0], b[0], unrolled);
  }
  return 0;
}

export const roadGrade = (station: number): number => (roadLift(station + 1) - roadLift(station - 1)) / 2;

function crestHeight(station: number): number {
  let height = 0;
  for (const crest of STATION.crests) {
    const along = (station - crest) / CREST.metres;
    if (along > 0 && along < 1) height += CREST.height * Math.sin(Math.PI * along) ** 2;
  }
  return height;
}

export function courseHeight(station: number, lateral: number, flat: number): number {
  if (station < STATION.rampFrom || station >= STATION.shoreFrom) return flat + crestHeight(station) + roadLift(station);
  if (station < STATION.rampTo) {
    if (Math.abs(lateral) > RAMP.halfWidth) return flat;
    return RAMP.height * ((station - STATION.rampFrom) / (STATION.rampTo - STATION.rampFrom)) ** 2;
  }
  if (station < STATION.roofFrom || station >= STATION.roofTo) return VOID;
  return ROOF.height + ROOF.lip * smoothstep(STATION.roofTo - ROOF.lipMetres, STATION.roofTo, station);
}

export const COURSE_RELIEF: Relief = {
  rails: [
    { station: STATION.funnelFrom, offset: WIDTH.wall },
    { station: STATION.rampFrom - 6, offset: RAMP.halfWidth },
    { station: STATION.roofFrom, offset: ROOF.halfWidth },
    { station: STATION.roofTo, offset: ROOF.halfWidth },
    { station: STATION.shoreFrom + 46, offset: WIDTH.wall },
  ],
  railBounce: 0.15,
  jumps: [
    { from: STATION.rampTo - 3, to: STATION.roofFrom, landing: STATION.rampTo + JUMP.trainMetres, height: ROOF.height, climb: JUMP.trainClimb, gravityScale: JUMP.gravityScale },
    { from: STATION.roofTo - 3, to: STATION.shoreFrom, landing: STATION.roofTo + JUMP.shoreMetres, height: 0, climb: JUMP.shoreClimb, gravityScale: JUMP.gravityScale },
  ],
  rescues: [
    { from: STATION.rampTo, to: STATION.shoreFrom, station: STATION.rampFrom - 150, speed: 46, below: -1.4 },
  ],
  hardLanding: 14,
  height: courseHeight,
  base: roadLift,
};

export const MIRAGE_COAST: TrackLayout = {
  points: circuitPoints(SECTIONS, [0, 0]),
  halfWidth: WIDTH.road,
  kerbWidth: WIDTH.kerb,
  wallOffset: WIDTH.wall,
  spacing: 1,
  relief: COURSE_RELIEF,
};
