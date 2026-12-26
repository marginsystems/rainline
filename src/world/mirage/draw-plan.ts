import { clamp } from '../../../sim/math.ts';
import { SKY_WAVES } from '../../../sim/mirage/world.ts';
import { ease } from './heave.ts';

export const DRAWBRIDGE = {
  wave: { ...SKY_WAVES.fork, trigger: 880 },
  rises: 1000,
  deep: 92,
  stands: 0.96,
  lamps: { from: 1086, metres: 44 },
  falls: [1160, 1316],
  pull: 2,
  rebound: { until: 1328, open: 0.0022 },
  leap: 60,
  spray: 5,
  jolt: { near: 0.9, far: 0.3 },
  voices: { near: 70, reach: 620, pace: 54, rate: [0.8, 1.2], falls: { sound: 'far-draw-falls', loud: 1.3 }, lands: { sound: 'far-draw-lands', loud: 2.5 }, water: { sound: 'craft-splash', loud: 1.7, rate: 0.82 } },
} as const;

export interface DrawPose {
  up: number;
  open: number;
}

export function drawPose(lead: number, into: DrawPose): DrawPose {
  const { wave, rises, deep, stands, falls: [from, to], pull, rebound } = DRAWBRIDGE, fallen = clamp((lead - from) / (to - from), 0, 1), back = clamp((lead - to) / (rebound.until - to), 0, 1);
  into.up = -deep * (1 - ease(clamp((lead - wave.trigger) / (rises - wave.trigger), 0, 1)));
  into.open = stands * (1 - fallen ** pull) + rebound.open * 4 * back * (1 - back);
  return into;
}

export const drawLit = (share: number): number => DRAWBRIDGE.lamps.from + DRAWBRIDGE.lamps.metres * clamp(share, 0, 1);

export type DrawMoment = 'falls' | 'lands';

export function createDrawWatch(): (lead: number) => DrawMoment | null {
  const { falls: [from, to], leap } = DRAWBRIDGE;
  let furthest = Number.NaN;
  return (lead) => {
    const before = furthest, moved = Math.abs(lead - before) >= leap || Number.isNaN(before);
    furthest = moved ? lead : Math.max(before, lead);
    const passed = (at: number): boolean => !moved && before < at && furthest >= at;
    return passed(to) ? 'lands' : passed(from) ? 'falls' : null;
  };
}
