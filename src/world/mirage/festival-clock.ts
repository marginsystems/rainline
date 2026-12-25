import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import { smoothstep } from '../../../sim/math.ts';
import type { LandmarkView } from './landmarks.ts';

const RESET = { jump: 60, halfSeconds: 0.24 } as const;

export function festivalClock() {
  let last: number | undefined, previousLap = 0, seconds = 0, visible = false;
  let fading = false, share = 1, next = 0;
  return {
    get seconds() { return seconds; },
    advance({ station, lap, dt }: Pick<LandmarkView, 'station' | 'lap' | 'dt'>, strength: number, start = 0): number {
      const moved = Math.abs(station - (last ?? station));
      const jump = lap < previousLap || Math.min(moved, COURSE_METRES - moved) > RESET.jump;
      if (last === undefined || (jump && (!visible || strength <= 0))) {
        seconds = start;
        share = 1;
        fading = false;
      } else {
        if (jump) {
          next = start;
          fading = true;
        }
        seconds += dt;
        if (fading) {
          next += dt;
          share = Math.max(0, share - dt / RESET.halfSeconds);
          if (share === 0 || strength <= 0) {
            seconds = next;
            fading = false;
          }
        } else share = Math.min(1, share + dt / RESET.halfSeconds);
      }
      visible = strength > 0;
      last = station;
      previousLap = lap;
      return strength * smoothstep(0, 1, share);
    },
  };
}
