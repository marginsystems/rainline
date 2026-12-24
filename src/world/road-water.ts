import { lerp, smoothstep } from '../../sim/math.ts';

export const HEADLIGHT_ON_WATER = { wet: [0, 0.3], share: 0.25 } as const;

export const headlightOnRoad = { share: 1 };

export const headlightShareOn = (wetness: number): number => lerp(1, HEADLIGHT_ON_WATER.share, smoothstep(...HEADLIGHT_ON_WATER.wet, wetness));

const WATER = {
  fillSeconds: 7,
  drainSeconds: 92,
} as const;

export function standingWater(level: number, rainfall: number, seconds: number): number {
  const target = Math.max(0, Math.min(1, rainfall));
  const time = target > level ? WATER.fillSeconds : WATER.drainSeconds;
  return level + (target - level) * -Math.expm1(-Math.max(0, seconds) / time);
}
