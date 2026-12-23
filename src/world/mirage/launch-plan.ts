import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { COURSE_METRES, STATION } from '../../../sim/mirage/course.ts';

export const LAUNCH_STATION = {
  missionFrom: 430,
  missionTo: 610,
  missionAt: 520,
  gridFrom: 2400,
  walkwayFrom: 1010,
  walkwayTo: 1105,
  armsFrom: 1276,
  igniteFrom: 1375,
  liftAt: STATION.rampTo,
} as const;

export const LAUNCH_CLOCK = {
  idle: -60,
  armsAt: -2.7,
  armsShut: -0.35,
  waterAt: -2.6,
  igniteAt: -1.5,
  held: -0.02,
  burnFull: 1.1,
  shut: 0.5,
  landAt: 2.2,
  landStart: -11.5,
  landBurn: 5.6,
  legs: [3.5, 1.5],
  calm: 90,
  slowest: 20,
  usual: 50,
  catchUp: 2.4,
  hurry: 1.7,
  landPace: [0.5, 1.7],
  landPull: 0.5,
  climbPace: [0.8, 1.32],
  jumpMetres: 60,
} as const;

export const CLIMB = {
  lift: 7.8,
  gain: 0.55,
  unseenAt: 5.3,
  highAt: 6.6,
  high: 2500,
  cruise: 230,
  most: 4300,
  step: 5,
  lean: { from: 60, to: 700, angle: 1.47 },
  turn: { from: 600, to: 2700, start: 0.02, end: 1.2 },
  fall: 5.5,
  drift: 26,
  halvings: 40,
} as const;

export const SHOW = {
  landing: { thrust: 0.42, lights: 0.5, water: 2, dries: 4, vapour: [1, 3], thickest: 0.6 },
  launch: { water: 0.9, dries: [9, 16], vapour: 0.5 },
} as const;

export type Act = 'stand' | 'launch' | 'land';

export interface LaunchState {
  readonly mission: number;
  readonly clock: number;
  readonly lap: number;
  readonly station: number;
}

export interface LaunchStep {
  readonly dt: number;
  readonly lap: number;
  readonly station: number;
  readonly speed: number;
}

export interface LaunchPose {
  readonly act: Act;
  readonly ship: boolean;
  readonly booster: boolean;
  readonly arms: number;
  readonly walkway: number;
  readonly legs: number;
  readonly water: number;
  readonly thrust: number;
  readonly vapour: number;
  readonly climb: number;
  readonly height: number;
  readonly aside: number;
}

export interface FlightPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lean: number;
  readonly turn: number;
}

export const actOf = (mission: number): Act => (mission === 0 ? 'stand' : mission % 2 === 1 ? 'launch' : 'land');

export function missionOf(lap: number, station: number): number {
  if (station < LAUNCH_STATION.missionAt) return Math.max(0, lap - 1);
  if (lap === 0 && station > LAUNCH_STATION.gridFrom) return 0;
  return Math.max(1, lap);
}

const pastRamp = (station: number): number => (station >= LAUNCH_STATION.missionAt ? station : station + COURSE_METRES) - LAUNCH_STATION.liftAt;

const dueAt = ({ station, speed }: LaunchStep): number => (station - LAUNCH_STATION.liftAt) / Math.max(speed, LAUNCH_CLOCK.slowest);

function begin(step: LaunchStep): LaunchState {
  const { lap, station } = step, { idle, usual, landStart } = LAUNCH_CLOCK, past = pastRamp(station), mission = missionOf(lap, station), act = actOf(mission), due = dueAt(step);
  return { mission, clock: act === 'stand' ? idle : past > 0 ? past / usual : act === 'land' && due > landStart ? due : idle, lap, station };
}

function jumped(before: LaunchState, { lap, station }: LaunchStep): boolean {
  const moved = Math.abs(station - before.station);
  return lap < before.lap || Math.min(moved, COURSE_METRES - moved) > LAUNCH_CLOCK.jumpMetres;
}

function launchClock(clock: number, step: LaunchStep): number {
  const { dt, station, speed } = step, { armsAt, igniteAt, held, usual, climbPace, catchUp, hurry, calm } = LAUNCH_CLOCK, { armsFrom, igniteFrom, liftAt } = LAUNCH_STATION;
  if (clock >= 0) return Math.min(clock + dt * clamp(speed / usual, ...climbPace), calm);
  if (clock < armsAt) {
    if (station < armsFrom) return clock;
    return armsAt;
  }
  const due = dueAt(step), next = clock + dt * (1 + clamp((due - clock) * catchUp, 0, hurry));
  if (clock <= igniteAt && next > igniteAt && due < igniteAt && station < igniteFrom) return igniteAt;
  return station < liftAt ? Math.min(next, held) : next;
}

function landClock(clock: number, step: LaunchStep): number {
  const { dt, station } = step, { landAt, landStart, landPace, landPull, idle, calm } = LAUNCH_CLOCK;
  if (clock >= landAt) return Math.min(clock + dt, calm);
  const due = station < LAUNCH_STATION.missionAt ? idle : dueAt(step);
  if (clock < landStart) return due < landStart ? clock : landStart;
  return clock + dt * clamp(1 + (due - clock) * landPull, ...landPace);
}

export function stepLaunch(before: LaunchState | null, step: LaunchStep): LaunchState {
  const { lap, station } = step;
  if (!before || jumped(before, step)) return begin(step);
  const wanted = missionOf(lap, station), changing = station > LAUNCH_STATION.missionFrom && station < LAUNCH_STATION.missionTo;
  if (changing && wanted !== before.mission) return { mission: wanted, clock: LAUNCH_CLOCK.idle, lap, station };
  const act = actOf(before.mission), clock = act === 'launch' ? launchClock(before.clock, step) : act === 'land' ? landClock(before.clock, step) : before.clock;
  return { mission: before.mission, clock, lap, station };
}

export function climbAt(clock: number): number {
  if (clock <= 0) return 0;
  const { lift, gain, unseenAt, highAt, high, cruise, most } = CLIMB, plain = (t: number): number => lift * t * t + gain * t * t * t;
  if (clock <= unseenAt) return plain(clock);
  if (clock >= highAt) return Math.min(most, high + (clock - highAt) * cruise);
  const share = (clock - unseenAt) / (highAt - unseenAt), start = plain(unseenAt);
  return Math.max(plain(clock), lerp(start, high, smoothstep(0, 1, share)));
}

function drawPath(): readonly FlightPoint[] {
  const { step, most, lean, turn } = CLIMB, points: FlightPoint[] = [];
  let x = 0, y = 0, z = 0;
  for (let metres = 0; metres <= most + step; metres += step) {
    const tilt = lean.angle * smoothstep(lean.from, lean.to, metres), bearing = lerp(turn.start, turn.end, smoothstep(turn.from, turn.to, metres));
    points.push({ x, y, z, lean: tilt, turn: bearing });
    x -= Math.sin(tilt) * Math.cos(bearing) * step;
    y += Math.cos(tilt) * step;
    z -= Math.sin(tilt) * Math.sin(bearing) * step;
  }
  return points;
}

const PATH = drawPath(), START: FlightPoint = { x: 0, y: 0, z: 0, lean: 0, turn: 0 };

export function flightAt(metres: number): FlightPoint {
  const at = clamp(metres, 0, CLIMB.most) / CLIMB.step, i = Math.floor(at), share = at - i, a = PATH[i] ?? START, b = PATH[i + 1] ?? a;
  return { x: lerp(a.x, b.x, share), y: lerp(a.y, b.y, share), z: lerp(a.z, b.z, share), lean: lerp(a.lean, b.lean, share), turn: lerp(a.turn, b.turn, share) };
}

export function clockAt(metres: number): number {
  let low = 0, high: number = LAUNCH_CLOCK.calm;
  for (let i = 0; i < CLIMB.halvings; i++) {
    const middle = (low + high) / 2;
    if (climbAt(middle) < metres) low = middle;
    else high = middle;
  }
  return high;
}

export function poseAt({ mission, clock, station }: LaunchState): LaunchPose {
  const act = actOf(mission), { armsAt, armsShut, waterAt, igniteAt, burnFull, shut, landAt, landBurn, legs } = LAUNCH_CLOCK, { landing, launch } = SHOW;
  const folded = act === 'stand' ? 0 : smoothstep(LAUNCH_STATION.walkwayFrom, LAUNCH_STATION.walkwayTo, station);
  if (act === 'land') {
    const left = Math.max(0, landAt - clock), flying = clock >= LAUNCH_CLOCK.landStart;
    return {
      act, ship: false, booster: flying, arms: 1, walkway: 1, legs: 1 - smoothstep(legs[1], legs[0], left), water: flying ? smoothstep(landBurn, landBurn - landing.water, left) * (1 - smoothstep(landAt, landAt + landing.dries, clock)) : 0,
      thrust: landing.thrust * (left > 0 ? smoothstep(landBurn, landBurn - landing.lights, left) : 1 - smoothstep(landAt, landAt + shut, clock)),
      vapour: smoothstep(landAt + landing.vapour[0], landAt + landing.vapour[1], clock) * landing.thickest, climb: 0, height: CLIMB.fall * left * left, aside: CLIMB.drift * (left / landBurn) ** 2,
    };
  }
  if (act === 'stand' || clock < armsAt) return { act, ship: true, booster: true, arms: 0, walkway: folded, legs: 0, water: 0, thrust: 0, vapour: 1, climb: 0, height: 0, aside: 0 };
  return {
    act, ship: true, booster: true, arms: smoothstep(armsAt, armsShut, clock), walkway: 1, legs: 0, water: smoothstep(waterAt, waterAt + launch.water, clock) * (1 - smoothstep(...launch.dries, clock)),
    thrust: smoothstep(igniteAt, igniteAt + burnFull, clock), vapour: 1 - smoothstep(igniteAt, igniteAt + launch.vapour, clock), climb: climbAt(clock), height: 0, aside: 0,
  };
}
