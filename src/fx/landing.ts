import { clamp, lerp } from '../../sim/math.ts';
import type { Particles } from './particles.ts';

export const LANDING = {
  metres: [35, 80],
  seconds: 0.26,
  perSecond: [460, 1350],
  colour: [3, 1.12, 0.2],
  tail: { share: 0.7, along: -1.9 },
  nose: { along: 1.75 },
  across: 0.78,
  lift: 0.05,
  carry: [0.42, 0.94],
  aside: 3.2,
  up: [0.2, 2.8],
  size: [0.012, 0.004],
  life: [0.2, 0.58],
} as const;

export interface Lander {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly vx: number;
  readonly vz: number;
}

export function landingForce(metres: number): number {
  return clamp((metres - LANDING.metres[0]) / (LANDING.metres[1] - LANDING.metres[0]), 0, 1);
}

export function createLanding(sparks: Pick<Particles, 'spawn'>, random: () => number = Math.random) {
  const between = ([from, to]: readonly [number, number]): number => lerp(from, to, random()), around = (reach: number): number => (random() * 2 - 1) * reach;
  let left = 0, force = 0, due = 0;

  function scrape(car: Lander, ground: number, dt: number): void {
    const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw), along = random() < LANDING.tail.share ? LANDING.tail.along : LANDING.nose.along, wide = around(LANDING.across), late = random() * dt, carry = between(LANDING.carry), aside = around(LANDING.aside);
    sparks.spawn({
      x: car.x + sin * along + cos * wide - car.vx * late, y: ground + LANDING.lift, z: car.z + cos * along - sin * wide - car.vz * late,
      vx: car.vx * carry + cos * aside, vy: between(LANDING.up), vz: car.vz * carry - sin * aside,
      life: between(LANDING.life), startSize: LANDING.size[0], endSize: LANDING.size[1], colour: LANDING.colour, alpha: 1, floor: ground,
    });
  }

  return (car: Lander, ground: number, metres: number | null, dt: number): number | null => {
    if (metres !== null) [force, left, due] = [landingForce(metres), landingForce(metres) > 0 ? LANDING.seconds : 0, 0];
    if (left <= 0) return metres;
    due += lerp(...LANDING.perSecond, force) * (left / LANDING.seconds) * dt;
    left -= dt;
    for (; due >= 1; due--) scrape(car, ground, dt);
    return metres;
  };
}
