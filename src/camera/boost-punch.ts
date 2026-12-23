import { createBoostFeel } from '../boost-feel.ts';
import type { CarState } from '../../sim/car.ts';
import { damp } from '../../sim/math.ts';

export const PUNCH = {
  fov: 5.1,
  distance: 0.68,
  drop: 0.055,
  nod: 0.0055,
  jolt: { fov: 0.9, distance: 0.27 },
  swell: { fov: 1.5, distance: 0.15 },
  tremble: { steady: 0.0022, swell: 0.0085 },
  cabinShare: 0.42,
  followRate: 24,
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
  const wantedFov = (): number => PUNCH.fov * feel.push + PUNCH.jolt.fov * feel.flash + PUNCH.swell.fov * feel.swell;
  const wantedDistance = (): number => PUNCH.distance * feel.push + PUNCH.jolt.distance * feel.flash + PUNCH.swell.distance * feel.swell;
  let fov = 0, distance = 0;
  return {
    get fov() { return fov; },
    get distance() { return distance; },
    get drop() { return PUNCH.drop * feel.push; },
    get nod() { return PUNCH.nod * (feel.flash + feel.push - feel.burn); },
    get tremble() { return PUNCH.tremble.steady * feel.burn + PUNCH.tremble.swell * feel.swell; },
    reset(boosting) {
      feel.reset(boosting);
      fov = wantedFov();
      distance = wantedDistance();
    },
    step(car, dt) {
      feel.step(car.boosting, car.boost, dt);
      fov = damp(fov, wantedFov(), PUNCH.followRate, dt);
      distance = damp(distance, wantedDistance(), PUNCH.followRate, dt);
      return feel.lit;
    },
  };
}
