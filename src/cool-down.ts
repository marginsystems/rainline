import { IDLE_INPUT, type CarInput, type CarState } from '../sim/car.ts';
import { clamp, damp, mod, wrapAngle } from '../sim/math.ts';
import { STATION } from '../sim/mirage/course.ts';
import { PARADE, paradeSpeed } from '../sim/mirage/race-end.ts';
import { SKY } from '../sim/mirage/sky-way.ts';
import { sampleAt, type Track } from '../sim/track.ts';
import { LAP, plansOf, steerOnto, type Other } from './lap-driver.ts';

export const COOL = {
  pace: 0.82,
  braking: 4,
  shed: 3.4,
  jump: { from: PARADE.gather[0], blind: STATION.rampFrom - 40, to: PARADE.settle[1], reach: 0.5 },
  fork: { from: SKY.parts - 170, to: SKY.nose, before: 4.6, after: 0, reach: 5 },
  home: -4.6,
  reach: 8,
  step: 0.5,
  thinkEvery: 6,
  sight: 4.2,
  tick: 0.1,
  body: { front: 5.3, back: 3.6, left: 1.6, right: 1.6 },
  lens: { front: 7, back: -4, left: -2.2, right: 4.6 },
  halfLength: 2.3,
  gentle: { accel: 2.2, fastest: 2.4 },
  quick: { accel: 7.5, fastest: 7 },
  ease: 0.8,
  cost: { crash: 40, slower: 0.5, lens: 5, home: 0.35, verge: 5, change: 0.2, haste: 6 },
  follow: { tail: 6, margin: 2, least: 0.5, pull: 0.3, calm: 3, hard: 9, stopping: 24 },
  hold: 0.3,
  gain: 0.14,
  brakeFrom: 2.5,
  brakeSpan: 14,
  gasRate: 3.2,
  brakeRate: 7,
  rest: 0.02,
  planSeconds: 0.3,
  astray: 0.5,
  straightened: 0.86,
  behind: 2.6,
  turnSpeed: 9,
  turnGas: 0.55,
  still: 2,
  stillSeconds: 2.4,
  waitSeconds: 4,
  carried: 12,
} as const;

export type CoolDown = (car: CarState, dt: number) => CarInput;

interface Haste {
  readonly accel: number;
  readonly fastest: number;
}

interface Box {
  readonly front: number;
  readonly back: number;
  readonly left: number;
  readonly right: number;
}

export interface Mover extends Pick<CarState, 'distance' | 'lateral' | 'speed'> {
  readonly wish: number;
}

function moved(metres: number, seconds: number, accel: number): number {
  const whole = 2 * Math.sqrt(Math.abs(metres) / accel), share = whole > 0 ? clamp(seconds / whole, 0, 1) : 1;
  return metres * (share < 0.5 ? 2 * share * share : 1 - 2 * (1 - share) * (1 - share));
}

export interface Meeting {
  readonly seconds: number;
  readonly depth: number;
}

const APART: Meeting = { seconds: Number.POSITIVE_INFINITY, depth: 0 };

export function meeting(car: Mover, lane: number, { accel }: Haste, other: Other, { front, back, left, right }: Box): Meeting {
  const gap = other.distance - car.distance, closing = car.speed - other.speed, near = -back - other.halfLength, far = front + other.halfLength, still = closing === 0;
  const [soon, late] = still ? gap > near && gap < far ? [0, COOL.sight] : [1, 0] : closing > 0 ? [(gap - far) / closing, (gap - near) / closing] : [(gap - near) / closing, (gap - far) / closing];
  let seconds = Number.POSITIVE_INFINITY, depth = 0;
  for (let at = Math.max(0, soon); at <= Math.min(late, COOL.sight); at += COOL.tick) {
    const aside = other.lateral - car.lateral - moved(lane - car.lateral, at, accel), into = Math.min(left + other.halfWidth - aside, aside + right + other.halfWidth);
    if (into <= 0) continue;
    seconds = Math.min(seconds, at);
    depth = Math.max(depth, into);
  }
  return depth > 0 ? { seconds, depth } : APART;
}

export interface Course {
  readonly lane: number;
  readonly haste: Haste;
  readonly cost: number;
}

const roomTo = (car: Mover, other: Other): number => other.distance - car.distance - other.halfLength - COOL.halfLength;

function needed(car: Mover, other: Other): number {
  const { margin, least } = COOL.follow, closing = Math.max(0, car.speed - Math.max(0, other.speed));
  return closing * closing / (2 * Math.max(roomTo(car, other) - margin, least));
}

function danger(car: Mover, other: Other, { seconds, depth }: Meeting): number {
  if (depth === 0) return 0;
  const { cost, follow, sight } = COOL, crash = cost.crash * (1 + sight - seconds), slower = roomTo(car, other) > 0 && other.speed >= 0;
  return slower ? Math.max(0, car.wish - other.speed) * cost.slower + crash * clamp((needed(car, other) - follow.calm) / (follow.hard - follow.calm), 0, 1) : crash;
}

function weigh(car: Mover, lane: number, held: number, home: number, haste: Haste, others: readonly Other[]): number {
  const { cost, step } = COOL, staying = Math.abs(lane - held) < step / 2;
  let worst = 0, depth = 0;
  for (const other of others) {
    if (staying && other.distance < car.distance - COOL.halfLength - other.halfLength) continue;
    worst = Math.max(worst, danger(car, other, meeting(car, lane, haste, other, COOL.body)));
    depth = Math.max(depth, meeting(car, lane, haste, other, COOL.lens).depth);
  }
  return worst + depth * cost.lens + Math.abs(lane - home) * (lane < home ? cost.verge : cost.home) + Math.abs(lane - held) * cost.change + (haste === COOL.quick ? cost.haste : 0);
}

export function chooseCourse(car: Mover, held: number, home: number, reach: number, others: readonly Other[]): Course {
  let best: Course = { lane: held, haste: COOL.gentle, cost: weigh(car, held, held, home, COOL.gentle, others) };
  for (const haste of [COOL.gentle, COOL.quick]) {
    if (haste === COOL.quick && best.cost < COOL.cost.crash) break;
    for (let lane = home - Math.floor((home + reach) / COOL.step) * COOL.step; lane <= reach; lane += COOL.step) {
      const cost = weigh(car, lane, held, home, haste, others);
      if (cost < best.cost) best = { lane, haste, cost };
    }
  }
  return best;
}

export interface Tailing {
  readonly speed: number;
  readonly braking: number;
}

const FREE: Tailing = { speed: Number.POSITIVE_INFINITY, braking: 0 };

export function tailing(car: Mover, { lane, haste }: Pick<Course, 'lane' | 'haste'>, others: readonly Other[]): Tailing {
  const { tail, pull } = COOL.follow;
  let { speed, braking } = FREE;
  for (const other of others) {
    const room = roomTo(car, other);
    if (room < 0 || meeting(car, lane, haste, other, COOL.body) === APART) continue;
    speed = Math.min(speed, Math.max(0, Math.max(0, other.speed) + (room - tail) * pull));
    braking = Math.max(braking, needed(car, other));
  }
  return { speed, braking };
}

export function createCoolDown(circuit: () => Track, others: () => readonly Other[], stuck: () => void, lap = (): number => circuit().length): CoolDown {
  const plans = plansOf(COOL.pace, COOL.braking);
  let track = circuit(), plan = plans(track);
  let lane = Number.NaN, line = 0, drift = 0, haste: Haste = COOL.gentle, behind = FREE, ticks = 0, boosting = false;
  let cap = Number.NaN, gas = Number.NaN, brake = 0, turning = 0, still = 0, last = Number.NaN;

  function turnRound(car: CarState, dt: number): CarInput {
    const here = sampleAt(track, car.trackIndex), off = wrapAngle(Math.atan2(here.tx, here.tz) - car.yaw);
    if (turning === 0 || Math.abs(off) < COOL.behind) turning = Math.abs(off) < COOL.behind ? Math.sign(off) : car.lateral > 0 ? 1 : -1;
    const fast = car.speed > COOL.turnSpeed;
    gas = damp(gas, fast ? 0 : COOL.turnGas, COOL.gasRate, dt);
    return { ...IDLE_INPUT, steer: turning, throttle: fast && car.forwardSpeed < 0 ? 1 : gas, brake: fast && car.forwardSpeed > 0 ? 1 : 0 };
  }

  function wishOf(car: CarState): number {
    return Math.min(cap, plan[mod(car.trackIndex + Math.round(car.speed * COOL.planSeconds / track.spacing), plan.length)] ?? PARADE.speed);
  }

  function near(car: CarState): Other[] {
    const metres = lap();
    return others().map((other) => ({ ...other, distance: other.distance - Math.round((other.distance - car.distance) / metres) * metres }));
  }

  function think(car: CarState, wish: number, station: number): void {
    const jumping = station > COOL.jump.from && station < COOL.jump.to, forking = station > COOL.fork.from && station < COOL.fork.to, course = forking ? { home: track.carried ? COOL.fork.after : COOL.fork.before, reach: COOL.fork.reach } : jumping ? { home: 0, reach: COOL.jump.reach } : COOL;
    if (Number.isNaN(lane)) {
      lane = line = car.lateral;
      drift = 0;
    }
    if (ticks++ % COOL.thinkEvery === 0) {
      const around = near(car), { distance, lateral, speed } = car, me: Mover = { distance, lateral, speed, wish }, chosen = chooseCourse(me, clamp(lane, -COOL.reach, COOL.reach), course.home, course.reach, around);
      lane = chosen.lane;
      haste = chosen.haste;
      behind = station > COOL.jump.blind && station < STATION.spanFrom ? FREE : tailing(me, chosen, around);
    }
  }

  return (car, dt) => {
    const station = car.progress;
    if (track !== circuit()) lane = Number.NaN;
    track = circuit();
    plan = plans(track);
    if (Number.isNaN(cap)) cap = car.speed;
    if (Number.isNaN(gas)) gas = clamp(car.speed / PARADE.speed, 0, 1);
    cap = Math.max(paradeSpeed(station), cap - COOL.shed * dt);
    if (Math.abs(car.distance - last) > COOL.carried) lane = Number.NaN;
    last = car.distance;
    still = car.speed < COOL.still ? still + dt : Math.min(still, 0);
    if (still > COOL.stillSeconds) {
      still = -COOL.waitSeconds;
      stuck();
    }
    const here = sampleAt(track, car.trackIndex), facing = Math.sin(car.yaw) * here.tx + Math.cos(car.yaw) * here.tz;
    if (facing < (turning === 0 ? COOL.astray : COOL.straightened)) return turnRound(car, dt);
    if (turning !== 0) {
      turning = 0;
      lane = Number.NaN;
    }
    const wish = wishOf(car);
    think(car, wish, station);
    const { accel, fastest } = Math.abs(drift) > COOL.gentle.fastest ? COOL.quick : haste, left = lane - line;
    const push = clamp((Math.sign(left) * Math.min(fastest, Math.sqrt(2 * accel * Math.abs(left)) * COOL.ease) - drift) / dt, -accel, accel);
    drift += push * dt;
    line += drift * dt;
    const steer = steerOnto(track, car, { line, drift, push }), calm = wish - car.speed, short = Math.min(wish, behind.speed) - car.speed, { follow } = COOL;
    gas = damp(gas, clamp((behind.speed < wish ? 0 : COOL.hold) + short * COOL.gain, 0, 1), COOL.gasRate, dt);
    brake = damp(brake, clamp(Math.max((-calm - COOL.brakeFrom) / COOL.brakeSpan, behind.braking > follow.calm ? behind.braking / follow.stopping : 0), 0, 1), COOL.brakeRate, dt);
    boosting = station > COOL.jump.from && station < STATION.rampTo && short > LAP.boostRoom && Math.abs(steer) < LAP.boostSteer && car.boost > (boosting ? LAP.boostUntil : LAP.boostFrom);
    return { ...IDLE_INPUT, steer, throttle: gas < COOL.rest ? 0 : gas, brake: brake < COOL.rest ? 0 : brake, boost: boosting };
  };
}
