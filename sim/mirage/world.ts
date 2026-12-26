import { clamp, smoothstep } from '../math.ts';
import { STATION } from './course.ts';

export interface Wave {
  readonly trigger: number;
  readonly from: number;
  readonly rate: number;
  readonly flipMetres: number;
  readonly until: number;
}

export const WAVES = {
  tunnel: { trigger: STATION.tunnelFrom + 44, from: STATION.tunnelFrom + 52, rate: 2.5, flipMetres: 74, until: 1000 },
  swap: { trigger: STATION.plateFrom - 6, from: STATION.plateFrom - 4, rate: 2.7, flipMetres: 66, until: STATION.shoreFrom + 40 },
  dissolve: { trigger: STATION.spanTo - 40, from: STATION.spanTo - 54, rate: 2.2, flipMetres: 60, until: STATION.shoreFrom + 40 },
} as const satisfies Record<string, Wave>;

export const PLATE_WAVE: Wave = { trigger: STATION.tunnelTo + 12, from: STATION.plateFrom + 16, rate: 2.7, flipMetres: 40, until: STATION.shoreFrom + 40 };

export const SKY_WAVES = {
  fork: { trigger: 1152, from: 1256, rate: 1, flipMetres: 34, until: STATION.shoreFrom + 40 },
  slip: { trigger: 1836, from: 1996, rate: 1.25, flipMetres: 40, until: 2580 },
} as const satisfies Record<string, Wave>;

export const LEAD = { reach: 200, short: 0.001 } as const;

export const TURN = {
  nightFrom: STATION.plateFrom + 14,
  nightTo: STATION.plateTo + 44,
  dayFrom: STATION.spanTo - 54,
  dayTo: STATION.spanTo + 76,
  duskFrom: STATION.tunnelTo - 130,
  duskTo: STATION.tunnelTo - 70,
  duskFadeFrom: STATION.rampTo + 24,
  duskFadeTo: STATION.spanFrom + 70,
  shelterMetres: 26,
  lateLamps: [60, 40],
} as const;

export function tilePhase(wave: Wave, station: number, tile: number, delay = 0): number {
  if (station < wave.trigger || station >= wave.until) return 0;
  const front = wave.from + (station - wave.trigger) * wave.rate;
  return clamp((front - tile - delay) / wave.flipMetres, 0, 1);
}

export function leadAhead(distance: number, racers: readonly { readonly distance: number }[]): number {
  return clamp(racers.reduce((most, racer) => Math.max(most, racer.distance - distance), 0), 0, LEAD.reach);
}

export function frontPhase(wave: Wave, station: number, ahead: number, tile: number, delay = 0): number {
  return station >= wave.until ? 0 : tilePhase(wave, Math.min(station + ahead, wave.until - LEAD.short), tile, delay);
}

export function nightPhase(station: number, tile: number, delay = 0): number {
  if (station >= WAVES.swap.until) return 0;
  return tilePhase(WAVES.swap, station, tile, delay) * (1 - tilePhase(WAVES.dissolve, station, tile, delay));
}

export function nightShare(station: number): number {
  return clamp((station - TURN.nightFrom) / (TURN.nightTo - TURN.nightFrom), 0, 1)
    * (1 - clamp((station - TURN.dayFrom) / (TURN.dayTo - TURN.dayFrom), 0, 1));
}

export function lateLamps(station: number): number {
  const [warmUp, coolDown] = TURN.lateLamps;
  return smoothstep(TURN.nightTo, TURN.nightTo + warmUp, station) * (1 - smoothstep(TURN.dayFrom, TURN.dayFrom + coolDown, station));
}

export function duskShare(station: number): number {
  return smoothstep(TURN.duskFrom, TURN.duskTo, station) * (1 - smoothstep(TURN.duskFadeFrom, TURN.duskFadeTo, station));
}

export function tunnelShelter(station: number): number {
  return smoothstep(STATION.tunnelFrom - TURN.shelterMetres / 2, STATION.tunnelFrom + TURN.shelterMetres, station)
    * (1 - smoothstep(STATION.tunnelTo - TURN.shelterMetres * 2, STATION.tunnelTo + TURN.shelterMetres / 2, station));
}

export interface WorldMoment {
  readonly station: number;
  readonly night: number;
  readonly dusk: number;
  readonly shelter: number;
}

export function worldAt(station: number): WorldMoment {
  return { station, night: nightShare(station), dusk: duskShare(station), shelter: tunnelShelter(station) };
}
