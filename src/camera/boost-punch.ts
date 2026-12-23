import { createBoostFeel } from '../boost-feel.ts';
import type { CarState } from '../../sim/car.ts';

export const PUNCH = {
  fov: 5.1,
  distance: 0.68,
  drop: 0.055,
  nod: 0.0055,
  jolt: { fov: 0.9, distance: 0.27 },
  swell: { fov: 1.5, distance: 0.15 },
  tremble: { steady: 0.0022, swell: 0.0085 },
  cabinShare: 0.42,
} as const;

export interface BoostPunch {
  readonly fov: number;
  readonly distance: number;
  readonly drop: number;
  readonly nod: number;
  readonly tremble: number;
  reset(boosting: boolean): void;
  step(car: Pick<CarState, 'boosting' | 'boost'>, dt: number): boolean;
}

export function createBoostPunch(): BoostPunch {
  const feel = createBoostFeel();
  return {
    get fov() { return PUNCH.fov * feel.push + PUNCH.jolt.fov * feel.flash + PUNCH.swell.fov * feel.swell; },
    get distance() { return PUNCH.distance * feel.push + PUNCH.jolt.distance * feel.flash + PUNCH.swell.distance * feel.swell; },
    get drop() { return PUNCH.drop * feel.push; },
    get nod() { return PUNCH.nod * (feel.flash + feel.push - feel.burn); },
    get tremble() { return PUNCH.tremble.steady * feel.burn + PUNCH.tremble.swell * feel.swell; },
    reset: feel.reset,
    step(car, dt) {
      feel.step(car.boosting, car.boost, dt);
      return feel.lit;
    },
  };
}
