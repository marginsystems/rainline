import { faultyLamp, TOWN_WEATHER } from './town-weather.ts';

export interface LampProfile {
  readonly colour: readonly [number, number, number];
  readonly brightness: number;
  readonly condition: 'steady' | 'flicker' | 'out';
  readonly delay: number;
}

export const TOWN_FIXTURES = {
  deadEvery: 23,
  flickerEvery: 17,
  hues: [[3.35, 2.12, 0.94], [2.85, 2.52, 1.79], [2.36, 2.46, 2.59], [3.11, 2.22, 1.37]],
  levels: [0.66, 0.86, 0.93, 1.01, 1.16],
  underpass: [42, 40, 49],
} as const;

export function lampProfile(serial: number): LampProfile {
  const identity = Math.abs(Math.trunc(serial));
  const condition = identity % TOWN_FIXTURES.deadEvery === 3 ? 'out' : identity % TOWN_FIXTURES.flickerEvery === 6 ? 'flicker' : 'steady';
  return {
    colour: TOWN_FIXTURES.hues[(identity + Math.floor(identity / 7)) % TOWN_FIXTURES.hues.length] ?? TOWN_FIXTURES.hues[0],
    brightness: TOWN_FIXTURES.levels[(identity * 3 + Math.floor(identity / 5)) % TOWN_FIXTURES.levels.length] ?? 1,
    condition,
    delay: identity * 1.973 % TOWN_WEATHER.faultyPeriod,
  };
}

export function fixtureOutput(profile: LampProfile, seconds: number): number {
  if (profile.condition === 'out') return 0;
  return profile.brightness * (profile.condition === 'flicker' ? faultyLamp(seconds, profile.delay) : 1);
}
