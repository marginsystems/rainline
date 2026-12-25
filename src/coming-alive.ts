import { smoothstep } from '../sim/math.ts';

export const COMING_ALIVE = { still: 0.001, seconds: 1.6 } as const;

export function createComingAlive(fromStill: boolean) {
  let shownFor = 0;
  return {
    pace(passed: number, shown: boolean, called: boolean): number {
      if (!fromStill) return 1;
      if (called) shownFor = COMING_ALIVE.seconds;
      else if (!shown) return COMING_ALIVE.still;
      else shownFor += passed;
      return Math.max(COMING_ALIVE.still, smoothstep(0, COMING_ALIVE.seconds, shownFor));
    },
  };
}
