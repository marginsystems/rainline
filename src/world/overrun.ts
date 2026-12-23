import { lerp } from '../../sim/math.ts';

export const OVERRUN = {
  minSpeed: 18,
  pressed: 0.6,
  released: 0.2,
  loadSeconds: 0.4,
  loadFade: 3,
  loadRpm: 0.55,
  liftRpm: 0.68,
  rest: { lift: 1.5, shift: 0.9 },
  shiftThrottle: 0.5,
  twice: 0.55,
  again: [0.15, 0.24],
} as const;

export type Backfire = 'lift' | 'again' | 'shift';

export function createOverrun(random: () => number = Math.random) {
  let load = 0, rest = 0, echo = 0, lastGear = 0;
  return {
    reset() {
      load = rest = echo = lastGear = 0;
    },
    step(gear: number, throttle: number, rpm: number, forwardSpeed: number, dt: number): Backfire | null {
      const shifted = lastGear > 0 && gear > lastGear, fast = forwardSpeed > OVERRUN.minSpeed, ready = fast && rest <= 0;
      lastGear = gear;
      rest = Math.max(0, rest - dt);
      if (echo > 0) {
        echo = throttle > OVERRUN.pressed ? 0 : echo - dt;
        if (echo < 0) {
          echo = 0;
          return fast ? 'again' : null;
        }
      }
      if (shifted && ready && throttle > OVERRUN.shiftThrottle) {
        rest = OVERRUN.rest.shift;
        return 'shift';
      }
      if (throttle > OVERRUN.pressed) {
        load = rpm > OVERRUN.loadRpm ? Math.min(OVERRUN.loadSeconds, load + dt) : load;
        return null;
      }
      const lifted = throttle < OVERRUN.released && load >= OVERRUN.loadSeconds;
      load = lifted ? 0 : Math.max(0, load - OVERRUN.loadFade * dt);
      if (!lifted || !ready || rpm <= OVERRUN.liftRpm) return null;
      rest = OVERRUN.rest.lift;
      if (random() < OVERRUN.twice) echo = lerp(...OVERRUN.again, random());
      return 'lift';
    },
  };
}
