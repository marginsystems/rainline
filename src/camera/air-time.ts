import { clamp, smoothstep } from '../../sim/math.ts';
import { stepSpring, type SpringSpec, type SpringState } from '../ui-spring.ts';

export const AIR_TIME = {
  rise: { response: 0.62, dampingFraction: 1 },
  settle: { response: 0.95, dampingFraction: 1 },
  worthSeconds: 0.12,
  longSeconds: [0.25, 1.3],
  shortShare: 0.42,
  fullFall: 7,
  climbWindow: 0.05,
  maxClimb: 24,
  rest: 1e-4,
} as const;

export interface Flight {
  readonly grounded: boolean;
}

export interface AirTime {
  readonly flying: boolean;
  readonly seconds: number;
  readonly share: number;
  readonly climb: number;
  readonly landed: number;
  reset(): void;
  step(ride: Flight | null, height: number, roadClimb: number, dt: number): void;
}

export function landingWeight(fall: number, seconds: number): number {
  if (seconds < AIR_TIME.worthSeconds) return 0;
  const long = smoothstep(...AIR_TIME.longSeconds, seconds);
  return clamp(fall / AIR_TIME.fullFall, 0, 1) * (AIR_TIME.shortShare + (1 - AIR_TIME.shortShare) * long);
}

export function createAirTime(): AirTime {
  const share: SpringState = { x: 0, v: 0 };
  let seconds = 0, landed = 0, climb = 0, height = Number.NaN;
  return {
    get flying() { return seconds >= AIR_TIME.worthSeconds; },
    get seconds() { return seconds; },
    get share() { return clamp(share.x, 0, 1); },
    get climb() { return climb; },
    get landed() { return landed; },
    reset() {
      share.x = share.v = seconds = landed = climb = 0;
      height = Number.NaN;
    },
    step(ride, next, roadClimb, dt) {
      landed = 0;
      if (dt <= 0) return;
      const moved = Number.isFinite(height) ? clamp((next - height) / dt, -AIR_TIME.maxClimb, AIR_TIME.maxClimb) : 0;
      height = next;
      if (ride && !ride.grounded) {
        climb += (moved - climb) * Math.min(1, dt / AIR_TIME.climbWindow);
        seconds += dt;
      } else {
        if (seconds > 0) landed = landingWeight(roadClimb - climb, seconds);
        seconds = 0;
        climb = moved;
      }
      const spec: SpringSpec = seconds > 0 ? AIR_TIME.rise : AIR_TIME.settle;
      stepSpring(share, seconds > 0 ? 1 : 0, spec, dt);
      if (seconds === 0 && Math.abs(share.x) < AIR_TIME.rest && Math.abs(share.v) < AIR_TIME.rest) share.x = share.v = 0;
    },
  };
}
