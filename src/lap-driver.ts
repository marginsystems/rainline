import type { CarInput, CarState } from '../sim/car.ts';
import { clamp, mod } from '../sim/math.ts';
import { STATION } from '../sim/mirage/course.ts';
import { SKY, SKY_LINE, type WayName } from '../sim/mirage/sky-way.ts';
import { locate, sampleAt, type Track } from '../sim/track.ts';

export const LAP = {
  pace: 1,
  slowestPace: 0.4,
  fastestPace: 1.6,
  grip: 12.2,
  corner: 9.4,
  top: 68,
  braking: 9.5,
  leadSeconds: 0.13,
  pull: 7,
  damp: 5,
  yawGain: 0.8,
  slowest: 8,
  straight: 1e-5,
  planSeconds: 0.26,
  brakeFrom: 1,
  brakeSpan: 6,
  boostFrom: 0.4,
  boostUntil: 0.04,
  boostRoom: 3,
  boostSteer: 0.55,
  carriedPull: 0.09,
} as const;

export const WEAVE = {
  reach: 7,
  step: 0.5,
  bridgeReach: 0.5,
  home: -3,
  seconds: 3.2,
  tick: 0.1,
  halfWidth: 0.98,
  halfLength: 2.3,
  sideRoom: 0.55,
  endRoom: 2,
  accel: 7.5,
  fastest: 7,
  ease: 0.8,
  crash: 40,
  homePull: 0.12,
  changeCost: 0.3,
  thinkEvery: 6,
  slowFor: 1.5,
  jumpFrom: STATION.funnelFrom - 20,
  jumpTo: STATION.shoreFrom - 60,
} as const;

export const FORK_LANES = { from: SKY.parts - 170, turns: SKY_LINE.leaves, to: SKY.nose, sky: 1.5, bridge: -6.4, reach: 1 } as const;

export const HUNT = { behind: 4, ahead: 70, reach: 7.5, parameter: 'hunt' } as const;

export interface Other {
  readonly distance: number;
  readonly lateral: number;
  readonly speed: number;
  readonly halfWidth: number;
  readonly halfLength: number;
}

export function capturePace(search: string): number {
  const pace = Number(new URLSearchParams(search).get('pace'));
  return Number.isFinite(pace) && pace > 0 ? clamp(pace, LAP.slowestPace, LAP.fastestPace) : LAP.pace;
}

export const captureHunts = (search: string): boolean => new URLSearchParams(search).get(HUNT.parameter) === '1';

type Mover = Pick<CarState, 'distance' | 'speed' | 'lateral'>;

export function preyOf(car: Mover, others: readonly Other[]): Other | null {
  let nearest: Other | null = null;
  for (const other of others) {
    const gap = other.distance - car.distance;
    if (gap > -HUNT.behind && gap < HUNT.ahead && other.speed > 0 && (!nearest || gap < nearest.distance - car.distance)) nearest = other;
  }
  return nearest;
}

export interface Threat {
  readonly seconds: number;
  readonly speed: number;
}

function crossed(metres: number, seconds: number): number {
  const whole = 2 * Math.sqrt(Math.abs(metres) / WEAVE.accel), share = whole > 0 ? clamp(seconds / whole, 0, 1) : 1;
  return metres * (share < 0.5 ? 2 * share * share : 1 - 2 * (1 - share) * (1 - share));
}

export function threatOn(car: Mover, lane: number, others: readonly Other[]): Threat | null {
  let first: Threat | null = null;
  for (const other of others) {
    const long = other.halfLength + WEAVE.halfLength, wide = other.halfWidth + WEAVE.halfWidth + WEAVE.sideRoom, gap = other.distance - car.distance;
    if (gap < -long) continue;
    for (let seconds = 0; seconds <= WEAVE.seconds && (!first || seconds < first.seconds); seconds += WEAVE.tick) {
      if (Math.abs(gap - (car.speed - other.speed) * seconds) < long + WEAVE.endRoom && Math.abs(car.lateral + crossed(lane - car.lateral, seconds) - other.lateral) < wide) first = { seconds, speed: other.speed };
    }
  }
  return first;
}

export function chooseLane(car: Mover, held: number, home: number, reach: number, others: readonly Other[], centre = 0): number {
  let best = held, least = Number.POSITIVE_INFINITY;
  for (let lane = centre - reach; lane <= centre + reach; lane += WEAVE.step) {
    const threat = threatOn(car, lane, others), cost = (threat ? WEAVE.crash * (1 + WEAVE.seconds - threat.seconds) : 0) + Math.abs(lane - home) * WEAVE.homePull + Math.abs(lane - held) * WEAVE.changeCost;
    if (cost >= least) continue;
    least = cost;
    best = lane;
  }
  return best;
}

export function withHands(driven: CarInput, hands: CarInput): CarInput {
  return {
    throttle: hands.brake > 0 ? 0 : Math.max(driven.throttle, hands.throttle),
    brake: Math.max(hands.brake, hands.throttle > 0 ? 0 : driven.brake),
    steer: hands.steer === 0 ? driven.steer : hands.steer,
    handbrake: driven.handbrake || hands.handbrake,
    boost: driven.boost || hands.boost,
  };
}

const isCarried = ({ carried }: Track, station: number): boolean => carried !== undefined && station >= carried[0] && station < carried[1];

export function planSpeeds(track: Track, pace: number, braking: number = LAP.braking): Float64Array {
  const count = track.samples.length, speeds = Float64Array.from(track.samples, ({ s, curvature }) => (isCarried(track, s) ? LAP.top : Math.min(LAP.top, Math.sqrt(LAP.corner * pace / Math.max(Math.abs(curvature), LAP.straight)))));
  for (let i = count * 2; i > 0; i--) {
    const next = speeds[i % count] ?? LAP.top, here = (i - 1) % count;
    speeds[here] = Math.min(speeds[here] ?? LAP.top, Math.sqrt(next * next + 2 * braking * track.spacing));
  }
  return speeds;
}

export interface Path {
  readonly line: number;
  readonly drift: number;
  readonly push: number;
}

export function steerAlong(track: Track, car: CarState, { line, drift, push }: Path): number {
  const speed = Math.max(car.speed, LAP.slowest), here = sampleAt(track, car.trackIndex), ahead = sampleAt(track, car.trackIndex + Math.round(speed * LAP.leadSeconds / track.spacing));
  const sideways = car.vx * here.nx + car.vz * here.nz, turn = speed * ahead.curvature + (push + LAP.pull * (line - car.lateral) + LAP.damp * (drift - sideways)) / speed;
  return clamp((turn + (turn - car.yawRate) * LAP.yawGain) * speed / LAP.grip, -1, 1);
}

export const steerOnto = (track: Track, car: CarState, path: Path): number => (isCarried(track, car.progress) ? clamp((path.line - car.lateral) * LAP.carriedPull, -1, 1) : steerAlong(track, car, path));

export const plansOf = (pace: number, braking?: number): (track: Track) => Float64Array => {
  const plans = new Map<Track, Float64Array>();
  return (track) => {
    const plan = plans.get(track) ?? planSpeeds(track, pace, braking);
    plans.set(track, plan);
    return plan;
  };
};

function seatOn(track: Track, car: CarState): CarState {
  const { index, lateral, progress } = locate(track, car.x, car.z, Math.round(car.progress / track.spacing));
  return { ...car, trackIndex: index, lateral, progress };
}

export function createLapDriver(circuit: () => Track, pace: number, hands: () => CarInput, others: () => readonly Other[], hunts = false, wish: WayName = 'bridge', sky: Track | null = null): (car: CarState, dt: number) => CarInput {
  const plans = plansOf(pace);
  let road: Track | null = null;
  let lane: number = WEAVE.home, line = Number.NaN, drift = 0, ticks = 0, boosting = false, threat: Threat | null = null;
  return (driven, dt) => {
    const under = circuit(), leads = wish === 'sky' && sky && !under.carried && driven.progress > FORK_LANES.turns && driven.progress < FORK_LANES.to ? sky : null, car = leads ? seatOn(leads, driven) : driven, track = leads ?? under, speeds = plans(track), station = car.progress, jumping = station > WEAVE.jumpFrom && station < WEAVE.jumpTo, forking = station > FORK_LANES.from && station < FORK_LANES.to;
    if (Number.isNaN(line) || track !== road) line = lane = car.lateral;
    road = track;
    if (ticks++ % WEAVE.thinkEvery === 0) {
      const near = leads ? others().map((other) => ({ ...other, lateral: other.lateral + car.lateral - driven.lateral })) : others(), prey = hunts && !jumping ? preyOf(car, near) : null;
      lane = prey ? clamp(prey.lateral, -HUNT.reach, HUNT.reach) : forking && !track.carried ? chooseLane(car, lane, FORK_LANES[wish], FORK_LANES.reach, near, FORK_LANES[wish]) : chooseLane(car, lane, track.carried || jumping ? 0 : WEAVE.home, jumping ? WEAVE.bridgeReach : WEAVE.reach, near);
      threat = prey ? null : threatOn(car, lane, near);
    }
    const left = lane - line, wantedDrift = Math.sign(left) * Math.min(WEAVE.fastest, Math.sqrt(2 * WEAVE.accel * Math.abs(left)) * WEAVE.ease), push = clamp((wantedDrift - drift) / dt, -WEAVE.accel, WEAVE.accel);
    drift += push * dt;
    line += drift * dt;
    const steer = steerOnto(track, car, { line, drift, push }), speed = Math.max(car.speed, LAP.slowest);
    const plan = speeds[mod(car.trackIndex + Math.round(speed * LAP.planSeconds / track.spacing), speeds.length)] ?? LAP.top;
    const wanted = threat && threat.seconds < WEAVE.slowFor && threat.speed < car.speed ? Math.min(plan, Math.max(threat.speed, 0)) : plan, over = car.speed - wanted;
    boosting = -over > LAP.boostRoom && Math.abs(steer) < LAP.boostSteer && car.boost > (boosting ? LAP.boostUntil : LAP.boostFrom);
    return withHands({ throttle: over > 0 ? 0 : 1, brake: clamp((over - LAP.brakeFrom) / LAP.brakeSpan, 0, 1), steer, handbrake: false, boost: boosting }, hands());
  };
}
