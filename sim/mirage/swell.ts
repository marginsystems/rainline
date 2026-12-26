import { clamp, lerp, smoothstep } from '../math.ts';
import type { Rail, Relief } from '../relief.ts';
import { buildTrack, type Track, type TrackLayout } from '../track.ts';
import { COURSE_METRES, MIRAGE_COAST, WIDTH } from './course.ts';
import { humped } from './hump.ts';
import { LEAD, tilePhase, type Wave } from './world.ts';

export const SWELL = {
  from: 2296, full: 2416, fades: 2476, to: 2572,
  hinge: -3.4, outer: 10.5, curl: 0.034,
  rail: { offset: 9.9, eases: 24, step: 6 },
  stands: 330,
  later: 32,
} as const;

export const SWELL_WAVE: Wave = { trigger: 2162, from: 2282, rate: 1, flipMetres: 46, until: COURSE_METRES + LEAD.reach + 1 };

export const swellShare = (station: number): number => smoothstep(SWELL.from, SWELL.full, station) * (1 - smoothstep(SWELL.fades, SWELL.to, station));

export function swellHeight(station: number, lateral: number): number {
  const out = clamp(lateral, SWELL.hinge, SWELL.outer) - SWELL.hinge;
  return out > 0 ? swellShare(station) * SWELL.curl * out * out / 2 : 0;
}

export const swellSlope = (station: number, lateral: number): number => (lateral > SWELL.hinge && lateral < SWELL.outer ? swellShare(station) * SWELL.curl * (lateral - SWELL.hinge) : 0);

export function swellPhase(station: number, ahead: number, at: number, delay = 0): number {
  if (station < SWELL.stands) return 1;
  return tilePhase(SWELL_WAVE, station + ahead, at, delay);
}

function outerRail(): readonly Rail[] {
  const { rail: { offset, eases, step }, from, to } = SWELL, count = Math.ceil((to - from) / step);
  return Array.from({ length: count + 1 }, (_, i) => {
    const station = lerp(from, to, i / count);
    return { station, offset: lerp(WIDTH.wall, offset, smoothstep(from, from + eases, station) * (1 - smoothstep(to - eases, to, station))) };
  });
}

export function swollen(track: Track): Track {
  const { relief } = track;
  if (!relief) return track;
  const banked: Relief = {
    ...relief,
    sides: { left: [...(relief.sides?.left ?? []), outerRail()], right: relief.sides?.right ?? [] },
    height: (station, lateral, flat) => relief.height(station, lateral, flat) + swellHeight(station, lateral),
    bank: swellSlope,
  };
  return { ...track, relief: banked };
}

export const drivenTrack = (layout: TrackLayout): Track => (layout === MIRAGE_COAST ? humped(swollen(buildTrack(layout))) : buildTrack(layout));
