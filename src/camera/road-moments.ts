import { clamp, damp, lerp, smoothstep } from '../../sim/math.ts';
import type { CarState } from '../../sim/car.ts';
import { COURSE_FEEL, crossed, JOINTS } from '../course-feel.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { tunnelShelter } from '../../sim/mirage/world.ts';
import type { Route } from '../road-route.ts';
import { stepSpring, type SpringState } from '../ui-spring.ts';
import { createAirTime, type AirTime, type Flight } from './air-time.ts';
import { craftPace } from './craft-view.ts';

export const MOMENTS = {
  airFloatRate: 11.5,
  airFallSpeed: [0, -5],
  airGradeRate: 0.95,
  airDistance: 0.95,
  airFov: 6,
  slow: { most: 0.2, down: [1412, 1426], up: [1442, 1460], fast: [34, 46] },
  airLow: 0.34,
  hit: { response: 0.42, dampingFraction: 0.42 },
  hitSpeed: 5.2,
  hitSeconds: 0.04,
  hitNod: 0.036,
  cabinFloat: 0.07,
  hitFov: 9,
  joint: { response: 0.115, dampingFraction: 0.3 },
  jointSpeed: 0.62,
  jointFull: 45,
  water: { least: 0.8, full: 11, share: 1.25 },
  wheelsDown: 0.9,
  leanPerAccel: 0.0013,
  maxLean: 0.018,
  leanRate: 3.4,
  leanSpeed: [12, 34],
  buffet: [44, 60],
  buffetSway: 0.036,
  buffetLift: 0.02,
  buffetLiftWave: [1.13, 4.2],
  buffetTunnelShare: 0.35,
  buffetWaves: [[1.9, 0, 0.5], [4.7, 1.1, 0.3], [11.3, 2.4, 0.2]],
} as const;

export interface RoadMoments {
  readonly air: AirTime;
  readonly dip: number;
  readonly seat: number;
  readonly nod: number;
  readonly rattle: number;
  readonly lean: number;
  readonly sway: number;
  readonly lift: number;
  readonly distance: number;
  readonly fov: number;
  readonly pace: number;
  readonly slammed: number;
  floatRate(normal: number): number;
  reset(): void;
  step(car: CarState, ride: Flight | null, height: number, grade: number, seconds: number, dt: number, route?: Route | null): void;
}

const CARRIED: Flight = { grounded: true };

const gust = (seconds: number, phase: number): number => MOMENTS.buffetWaves.reduce((sum, [rate, offset, share]) => sum + Math.sin(seconds * rate + offset + phase) * share, 0);

export function slowTime(station: number, speed: number, share: number): number {
  const { most, down, up, fast } = MOMENTS.slow;
  return 1 - most * smoothstep(...down, station) * (1 - smoothstep(...up, station)) * smoothstep(...fast, speed) * share;
}

export function slamWeight(rise: number): number {
  const { least, full } = MOMENTS.water;
  return rise > least ? clamp(rise / full, 0, 1) : 0;
}

export function createRoadMoments(): RoadMoments {
  const [liftRate, liftPhase] = MOMENTS.buffetLiftWave;
  const air = createAirTime(), hit: SpringState = { x: 0, v: 0 }, joint: SpringState = { x: 0, v: 0 };
  let pace = 1, blow = 0, lean = 0, sway = 0, lift = 0, station = Number.NaN, along = Number.NaN, splash = Number.NaN, slammed = 0;
  const strike = (from: number, to: number, speed: number): void => {
    for (const axle of [COURSE_FEEL.axle, -COURSE_FEEL.axle]) if (crossed(JOINTS, from + axle, to + axle)) joint.v -= MOMENTS.jointSpeed * clamp(speed / MOMENTS.jointFull, 0, 1);
  };
  return {
    air,
    get dip() { return hit.x - MOMENTS.airLow * air.share; },
    get seat() { return hit.x + joint.x + MOMENTS.cabinFloat * air.share; },
    get nod() { return hit.x * MOMENTS.hitNod; },
    get rattle() { return joint.x; },
    get lean() { return lean; },
    get sway() { return sway; },
    get lift() { return lift; },
    get distance() { return air.share * MOMENTS.airDistance; },
    get fov() { return air.share * MOMENTS.airFov + hit.x * MOMENTS.hitFov; },
    get pace() { return pace; },
    get slammed() { return slammed; },
    floatRate(normal) { return lerp(normal, Math.max(normal, MOMENTS.airFloatRate), air.share * smoothstep(0, 1, (air.climb - MOMENTS.airFallSpeed[0]) / (MOMENTS.airFallSpeed[1] - MOMENTS.airFallSpeed[0]))); },
    reset() {
      air.reset();
      hit.x = hit.v = joint.x = joint.v = blow = lean = sway = lift = slammed = 0;
      station = along = splash = Number.NaN;
      pace = 1;
    },
    step(car, ride, height, grade, seconds, dt, route = null) {
      if (dt <= 0) return;
      const place = route?.station ?? car.progress, craft = route?.craft ?? null, onRoad = route === null || route.way === 'bridge';
      air.step(ride && craft && craft.kind !== 'car' ? CARRIED : ride, height, grade * car.speed, dt);
      slammed = craft ? slamWeight(craft.splash - splash) : 0;
      splash = craft?.splash ?? Number.NaN;
      blow += MOMENTS.hitSpeed * (air.landed + MOMENTS.water.share * slammed);
      const passed = blow * (1 - Math.exp(-dt / MOMENTS.hitSeconds));
      blow -= passed;
      hit.v -= passed;
      pace = !onRoad ? craftPace(route.along, car.speed) : ride && air.flying ? slowTime(place, car.speed, air.share) : 1;
      if (onRoad && ride?.grounded && Number.isFinite(station)) strike(station, place, car.speed);
      if (!onRoad && along < SKY.wheels && route.along >= SKY.wheels) joint.v -= MOMENTS.wheelsDown;
      station = onRoad ? place : Number.NaN;
      along = onRoad ? Number.NaN : route.along;
      stepSpring(hit, 0, MOMENTS.hit, dt);
      stepSpring(joint, 0, MOMENTS.joint, dt);
      const held = ride ? 1 - air.share : 0;
      lean = damp(lean, clamp(car.latAccel * MOMENTS.leanPerAccel, -MOMENTS.maxLean, MOMENTS.maxLean) * smoothstep(...MOMENTS.leanSpeed, car.speed) * held, MOMENTS.leanRate, dt);
      const push = ride ? smoothstep(...MOMENTS.buffet, car.speed) * lerp(1, MOMENTS.buffetTunnelShare, tunnelShelter(place)) : 0;
      sway = gust(seconds, 0) * push * MOMENTS.buffetSway;
      lift = gust(seconds * liftRate, liftPhase) * push * MOMENTS.buffetLift;
    },
  };
}
