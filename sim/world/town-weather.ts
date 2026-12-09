import { clamp, mod, smoothstep } from '../math.ts';

export const TOWN_WEATHER = {
  afternoonHour: 15.35,
  verticalSunScale: 0.82,
  sunZ: 0.28,
  cloudSeconds: 187,
  firstBandOffset: 0.72,
  cloudBandSeconds: 329,
  secondBandOffset: 0.22,
  rain: [0.64, 0.84],
  faultyPeriod: 7.8,
  faultyBurst: 0.56,
  faultyDuty: 13,
  faultyLow: 0.16,
} as const;

export interface TownWeather {
  day: number; dusk: number; angle: number; clouds: number; rain: number;
}

const angle = (TOWN_WEATHER.afternoonHour / 24 - 0.25) * Math.PI * 2;
const sunX = -Math.cos(angle), sunY = Math.sin(angle) * TOWN_WEATHER.verticalSunScale;
const length = Math.hypot(sunX, sunY, TOWN_WEATHER.sunZ);
export const TOWN_SUN = [sunX / length, sunY / length, TOWN_WEATHER.sunZ / length] as const;

export function townWeather(seconds: number, out: TownWeather = { day: 0, dusk: 0, angle: 0, clouds: 0, rain: 0 }): TownWeather {
  const bank = Math.sin((seconds / TOWN_WEATHER.cloudSeconds + TOWN_WEATHER.firstBandOffset) * Math.PI * 2);
  const passing = Math.sin((seconds / TOWN_WEATHER.cloudBandSeconds + TOWN_WEATHER.secondBandOffset) * Math.PI * 2);
  out.day = 1;
  out.dusk = 0;
  out.angle = angle;
  out.clouds = clamp(0.5 + bank * 0.29 + passing * 0.23, 0.13, 0.98);
  out.rain = smoothstep(...TOWN_WEATHER.rain, out.clouds);
  return out;
}

export function faultyLamp(seconds: number, offset: number): number {
  const phase = mod(seconds + offset, TOWN_WEATHER.faultyPeriod);
  if (phase >= TOWN_WEATHER.faultyBurst) return 1;
  return Math.sin(phase * TOWN_WEATHER.faultyDuty * Math.PI * 2) < 0 ? TOWN_WEATHER.faultyLow : 1;
}
