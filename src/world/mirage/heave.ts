import { clamp, lerp } from '../../../sim/math.ts';
import { frontPhase, LEAD, SKY_WAVES, type Wave } from '../../../sim/mirage/world.ts';

export const HEAVE = {
  arrives: 0.8,
  over: 0.16,
  tilt: 0.055,
  sinks: 10,
  goes: { metres: 90, dark: 0.16, drop: 24 },
  waves: {
    deck: { ...SKY_WAVES.fork, flipMetres: 72 },
    wall: { ...SKY_WAVES.fork, flipMetres: 44 },
    opens: { ...SKY_WAVES.fork, flipMetres: 30 },
    slip: { ...SKY_WAVES.slip, flipMetres: 116 },
    parapet: { ...SKY_WAVES.slip, flipMetres: 52 },
  },
} as const;

export interface HeavePose {
  up: number;
  tilt: number;
}

export const ease = (share: number): number => share * share * share * (share * (share * 6 - 15) + 10);

export function heave(phase: number, drop: number, into: HeavePose, over: number = HEAVE.over): HeavePose {
  const { arrives, tilt } = HEAVE;
  if (phase >= 1) {
    into.up = into.tilt = 0;
  } else if (phase < arrives) {
    const come = ease(Math.max(phase, 0) / arrives);
    into.up = (drop + over) * come - drop;
    into.tilt = tilt * (1 - come);
  } else {
    into.up = over * (1 + Math.cos(Math.PI * (phase - arrives) / (1 - arrives))) / 2;
    into.tilt = 0;
  }
  return into;
}

export const sinking = (share: number): number => (share <= 0 ? 0 : -HEAVE.sinks * share * share * share);

export const lateBy = (wave: Wave, at: number): number => Math.max(0, wave.from - at);

export const settledAt = (wave: Wave, at: number, delay = lateBy(wave, at)): number => wave.trigger + Math.max(0, at + delay + wave.flipMetres - wave.from) / wave.rate;

const goesAt = (wave: Wave, station: number): number => clamp(1 + (station - wave.until) / HEAVE.goes.metres, 0, 1);

export const goneShare = (wave: Wave, station: number): number => ease(clamp((goesAt(wave, station) - HEAVE.goes.dark) / (1 - HEAVE.goes.dark), 0, 1));

export const risen = (wave: Wave, station: number, ahead: number, at: number): number => frontPhase(wave, station, ahead, at, lateBy(wave, at)) * (1 - goneShare(wave, station));

export function leadStation(wave: Wave, station: number, ahead: number): number {
  if (station >= wave.until) return 0;
  return lerp(Math.min(station + ahead, wave.until - LEAD.short), wave.trigger + LEAD.short, clamp(goesAt(wave, station) / HEAVE.goes.dark, 0, 1));
}
