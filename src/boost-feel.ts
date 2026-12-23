import { damp, smoothstep } from '../sim/math.ts';
import { stepSpring, type SpringState } from './ui-spring.ts';

export const BOOST_FEEL = {
  push: { response: 0.34, dampingFraction: 0.56 },
  release: { response: 0.5, dampingFraction: 0.6 },
  rise: 0.05,
  fall: 0.15,
  flashRise: 0.035,
  flashFade: 0.075,
  flashOver: 0.6,
  lastTenth: [0.015, 0.11],
  swellRate: 18,
} as const;

export interface BoostFeel {
  readonly burn: number;
  readonly push: number;
  readonly flash: number;
  readonly swell: number;
  readonly lit: boolean;
  readonly spent: boolean;
  step(boosting: boolean, left: number, dt: number): void;
  reset(boosting?: boolean): void;
}

export function createBoostFeel(): BoostFeel {
  const spring: SpringState = { x: 0, v: 0 };
  let on = false, burn = 0, swell = 0, age: number = BOOST_FEEL.flashOver, lit = false, spent = false;
  return {
    get burn() { return burn; },
    get push() { return spring.x; },
    get flash() {
      return age >= BOOST_FEEL.flashOver ? 0 : smoothstep(0, BOOST_FEEL.flashRise, age) * Math.exp(-Math.max(0, age - BOOST_FEEL.flashRise) / BOOST_FEEL.flashFade);
    },
    get swell() { return swell; },
    get lit() { return lit; },
    get spent() { return spent; },
    step(boosting, left, dt) {
      lit = boosting && !on;
      spent = on && !boosting;
      on = boosting;
      if (lit) age = 0;
      if (dt <= 0) return;
      age = Math.min(BOOST_FEEL.flashOver, age + dt);
      burn = on ? Math.min(1, burn + dt / BOOST_FEEL.rise) : Math.max(0, burn - dt / BOOST_FEEL.fall);
      swell = damp(swell, on ? 1 - smoothstep(...BOOST_FEEL.lastTenth, left) : 0, BOOST_FEEL.swellRate, dt);
      stepSpring(spring, on ? 1 : 0, on ? BOOST_FEEL.push : BOOST_FEEL.release, dt);
    },
    reset(boosting = false) {
      on = boosting;
      lit = spent = false;
      burn = spring.x = boosting ? 1 : 0;
      spring.v = swell = 0;
      age = BOOST_FEEL.flashOver;
    },
  };
}
