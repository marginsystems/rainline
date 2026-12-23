import { clamp } from '../../sim/math.ts';
import { burst, type Particles } from './particles.ts';

export const LANDING = {
  metres: [35, 100],
  count: [24, 74],
  speed: [5, 9],
  colour: [3.6, 1.9, 0.55],
  behind: [1.35, -1.25],
  across: 0.82,
  lift: 0.06,
} as const;

export interface Lander {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export function landingForce(metres: number): number {
  return clamp((metres - LANDING.metres[0]) / (LANDING.metres[1] - LANDING.metres[0]), 0, 1);
}

export function strikeLanding(sparks: Particles, car: Lander, ground: number, metres: number): number {
  const force = landingForce(metres), sin = Math.sin(car.yaw), cos = Math.cos(car.yaw);
  if (force <= 0) return metres;
  const count = Math.round(LANDING.count[0] + (LANDING.count[1] - LANDING.count[0]) * force), speed = LANDING.speed[0] + (LANDING.speed[1] - LANDING.speed[0]) * force;
  for (const along of LANDING.behind) for (const side of [-LANDING.across, LANDING.across]) burst(sparks, car.x - sin * along + cos * side, ground + LANDING.lift, car.z - cos * along - sin * side, count, speed, LANDING.colour);
  return metres;
}
