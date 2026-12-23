import { clamp, damp, smoothstep, wrapAngle } from '../math.ts';
import { CAR_CONTACT, pastWall, type RoadBody } from '../world/car-contact.ts';

export const LOOSE = {
  wheels: [[-0.83, 1.31], [0.83, 1.31], [-0.83, -1.36], [0.83, -1.36]],
  slide: 17,
  corner: 19,
  slip: 0.16,
  inertia: 1.76,
  leastRoll: 1.2,
  leastSlide: 0.8,
  fromTurn: 0.95,
  fromForce: 9,
  twitchTurn: 0.5,
  twitchLean: 0.34,
  quarter: { behind: 0.85, push: [2.2, 5], strength: [0.8, 1.5], turn: 1.7 },
  hardTurn: 1.1,
  mostTurn: 4.2,
  wind: { from: 2.4, rate: 0.7 },
  round: { least: 1.9, per: 1.7, slowest: 1.35, push: 5 },
  lock: { rear: [0.3, 0.92], front: [0, 0.5], from: [0.8, 1.7], rate: 9 },
  react: [0.2, 0.42],
  reactFrom: 0.6,
  wrongWay: 0.34,
  twitch: 0.62,
  counter: 0.62,
  counterRate: 5,
  counterGain: 1.2,
  catchRate: 7,
  catchTurn: 3.6,
  twitchGrip: 0.5,
  straight: 0.42,
  straightTurn: 0.9,
  leastSeconds: 0.35,
  spinSeconds: 1.3,
  spinTurned: 1.2,
  slow: 7.5,
  slowBack: 11,
  backwards: 2.2,
  longest: 5,
  gather: { turn: 2.5, turnAccel: 7.5, turnGain: 2.8, cornering: 15, crawl: 4.6, accel: 10.5, grip: 5.5, gripMost: 11, swing: 1.15, facing: 0.85, lean: 0.045, leanMost: 0.26, leastForward: 4, swinging: [0.35, 1], swingPull: 0.35, steer: 0.7, spinning: { from: 0.05, below: 9, rear: 0.9 } },
  join: { heading: 0.3, turn: 0.55, speed: 9 },
  rail: { bounce: 0.22, friction: 0.28 },
  wheelspin: 11,
  called: 1.45,
} as const;

export interface Loose {
  phase: 'slide' | 'gather';
  seconds: number;
  strength: number;
  late: number;
  way: number;
  least: number;
  steer: number;
  turned: number;
  most: number;
  rear: number;
  front: number;
  byPlayer: boolean;
  called: boolean;
}

export interface Mover {
  yaw: number;
  vx: number;
  vz: number;
  turn: number;
}

export interface Lane {
  readonly tx: number;
  readonly tz: number;
  readonly lateral: number;
  readonly aim: number;
  readonly cruise: number;
}

export const letGo = (strength: number, byPlayer: boolean): Loose => ({
  phase: 'slide', seconds: 0, strength, late: LOOSE.react[0] + (LOOSE.react[1] - LOOSE.react[0]) * clamp(strength - LOOSE.reactFrom, 0, 1), way: 0, least: strength < 1 ? 0 : LOOSE.round.least + LOOSE.round.per * clamp(strength - 1, 0, 1), steer: 0, turned: 0, most: 0, rear: 0, front: 0, byPlayer, called: false,
});

export const spinsForPlayer = (loose: Loose | null, speed: number): boolean => loose !== null && loose.byPlayer && loose.least >= LOOSE.called && speed > LOOSE.slowBack;

export interface Jolt {
  readonly turn: number;
  readonly force: number;
  readonly behind: number;
  readonly aside: number;
}

const quarterHit = ({ behind, aside }: Jolt): number => {
  const { quarter } = LOOSE, [from, to] = quarter.push, share = clamp((aside - from) / (to - from), 0, 1);
  return -behind > quarter.behind && aside > from ? quarter.strength[0] + (quarter.strength[1] - quarter.strength[0]) * share : 0;
};

export function strengthOf(jolt: Jolt): number {
  return Math.max(Math.abs(jolt.turn) / LOOSE.fromTurn, jolt.force / LOOSE.fromForce, quarterHit(jolt));
}

export function kickTurn(turn: number, jolt: Jolt): number {
  const rules = LOOSE, way = Math.sign(turn) || 1, least = quarterHit(jolt) >= 1 ? rules.quarter.turn : jolt.force > rules.fromForce ? rules.hardTurn : 0;
  return clamp(way * Math.max(Math.abs(turn), least), -rules.mostTurn, rules.mostTurn);
}

function tyres(mover: Mover, loose: Loose, grip: number, dt: number): void {
  const rules = LOOSE, sin = Math.sin(mover.yaw), cos = Math.cos(mover.yaw), { inertia } = rules;
  let ax = 0, az = 0, spin = 0;
  for (const [px, pz] of rules.wheels) {
    const front = pz > 0, lock = front ? loose.front : loose.rear, rx = px * cos + pz * sin, rz = -px * sin + pz * cos, ux = mover.vx + mover.turn * rz, uz = mover.vz - mover.turn * rx;
    const heading = mover.yaw + (front ? loose.steer : 0), fx = Math.sin(heading), fz = Math.cos(heading), along = ux * fx + uz * fz, across = ux * fz - uz * fx, speed = Math.hypot(ux, uz);
    const hold = -grip * clamp(across / Math.max(Math.abs(along) * rules.slip, rules.leastRoll), -1, 1) * (1 - lock), drag = -rules.slide * lock / Math.max(speed, rules.leastSlide);
    const pushX = (hold * fz + drag * ux) / 4, pushZ = (-hold * fx + drag * uz) / 4;
    ax += pushX;
    az += pushZ;
    spin += (rz * pushX - rx * pushZ) / inertia;
  }
  mover.vx += ax * dt;
  mover.vz += az * dt;
  const turn = mover.turn + spin * dt, wind = Math.max(0, Math.abs(turn) - rules.wind.from) * rules.wind.rate * dt;
  mover.turn = clamp(turn - Math.sign(turn) * wind, -rules.mostTurn, rules.mostTurn);
}

export function slideOn(mover: Mover, loose: Loose, dt: number): void {
  const rules = LOOSE, speed = Math.hypot(mover.vx, mover.vz), slip = wrapAngle(Math.atan2(mover.vx, mover.vz) - mover.yaw), hard = clamp((loose.strength - rules.lock.from[0]) / (rules.lock.from[1] - rules.lock.from[0]), 0, 1), spinning = loose.strength >= 1;
  loose.seconds += dt;
  loose.turned += mover.turn * dt;
  loose.most = Math.max(loose.most, Math.abs(loose.turned));
  const round = spinning && loose.most < loose.least && speed > rules.slowBack, awake = loose.seconds > loose.late && !round, back = Math.abs(slip) > rules.backwards, straight = Math.abs(slip) < rules.straight && Math.abs(mover.turn) < rules.straightTurn;
  const [loosest, tightest] = rules.lock.rear, rear = !spinning ? (awake ? 0 : rules.twitch) : round || back ? tightest : loosest + (tightest - loosest) * hard, front = !spinning || round ? 0 : back ? tightest : rules.lock.front[0] + (rules.lock.front[1] - rules.lock.front[0]) * hard;
  loose.rear = damp(loose.rear, rear, rules.lock.rate, dt);
  loose.front = damp(loose.front, front, rules.lock.rate, dt);
  loose.steer = damp(loose.steer, awake ? (back ? 0 : clamp(slip * rules.counterGain, -rules.counter, rules.counter)) : Math.sign(mover.turn) * rules.wrongWay, rules.counterRate, dt);
  tyres(mover, loose, rules.corner * (spinning ? 1 : rules.twitchGrip), dt);
  if (round && Math.abs(mover.turn) < rules.round.slowest) mover.turn += (Math.sign(loose.turned) || 1) * rules.round.push * dt;
  if (!spinning && awake) mover.turn = damp(mover.turn, slip * rules.catchTurn, rules.catchRate, dt);
  if (loose.seconds < rules.leastSeconds) return;
  const caught = straight && awake && (!spinning || loose.most > rules.spinTurned || loose.seconds > rules.spinSeconds);
  if (speed < (back ? rules.slowBack : rules.slow) || caught || loose.seconds > rules.longest) loose.phase = 'gather';
}

export function gatherUp(mover: Mover, loose: Loose, lane: Lane, dt: number): boolean {
  const rules = LOOSE.gather, { join } = LOOSE, sin = Math.sin(mover.yaw), cos = Math.cos(mover.yaw), forward = mover.vx * sin + mover.vz * cos, aside = mover.vx * cos - mover.vz * sin;
  const ahead = wrapAngle(Math.atan2(lane.tx, lane.tz) - mover.yaw), lean = clamp((lane.aim - lane.lateral) * rules.lean, -rules.leanMost, rules.leanMost), short = wrapAngle(ahead + lean);
  if (loose.way === 0) loose.way = Math.abs(short) > LOOSE.backwards ? Math.sign(lane.lateral) || 1 : Math.sign(short) || 1;
  const left = Math.abs(short) > LOOSE.backwards && Math.sign(short) !== loose.way ? loose.way * (Math.PI * 2 - Math.abs(short)) : short, off = Math.abs(left);
  loose.seconds += dt;
  const quick = Math.min(rules.turn, rules.cornering / Math.max(Math.abs(forward), rules.leastForward)), rate = clamp(left * rules.turnGain, -quick, quick);
  mover.turn += clamp(rate - mover.turn, -rules.turnAccel * dt, rules.turnAccel * dt);
  const swinging = smoothstep(rules.swinging[0], rules.swinging[1], off), goal = off > rules.facing ? rules.crawl : Math.max(rules.crawl, lane.cruise), pull = rules.accel * (1 - swinging * rules.swingPull);
  const nextForward = forward + clamp(goal - forward, -LOOSE.slide * dt, pull * dt), wanted = -mover.turn * rules.swing * swinging, nextAside = aside + clamp((wanted - aside) * rules.grip * dt, -rules.gripMost * dt, rules.gripMost * dt);
  mover.vx = sin * nextForward + cos * nextAside;
  mover.vz = cos * nextForward - sin * nextAside;
  loose.steer = damp(loose.steer, clamp(left * rules.steer, -LOOSE.counter, LOOSE.counter), LOOSE.counterRate, dt);
  loose.rear = damp(loose.rear, swinging > rules.spinning.from || (forward < rules.spinning.below && goal > forward) ? rules.spinning.rear : 0, LOOSE.lock.rate, dt);
  loose.front = damp(loose.front, 0, LOOSE.lock.rate, dt);
  return Math.abs(ahead) < join.heading && Math.abs(mover.turn) < join.turn && forward > join.speed;
}

export interface Graze {
  readonly x: number;
  readonly z: number;
  readonly nx: number;
  readonly nz: number;
  readonly force: number;
  readonly sliding: number;
}

export function offTheRail(body: RoadBody): Graze | null {
  const wall = pastWall(body), { corridor } = body, rules = LOOSE.rail;
  if (!wall || !corridor || wall.over <= 0) return null;
  const nx = -corridor.tz * wall.side, nz = corridor.tx * wall.side, { x: rx, z: rz } = wall, ux = body.vx + body.turn * rz, uz = body.vz - body.turn * rx, closing = -(ux * nx + uz * nz), tx = -nz, tz = nx, sliding = ux * tx + uz * tz;
  body.x += nx * (wall.over + CAR_CONTACT.gap);
  body.z += nz * (wall.over + CAR_CONTACT.gap);
  const touch: Graze = { x: body.x + rx, z: body.z + rz, nx, nz, force: Math.max(0, closing), sliding: Math.abs(sliding) };
  if (closing <= 0) return touch;
  const arm = rz * nx - rx * nz, grip = rz * tx - rx * tz, push = (1 + rules.bounce) * closing / (1 / body.mass + arm * arm / body.inertia), slid = sliding + arm * grip / body.inertia * push, most = rules.friction * push;
  const drag = clamp(-slid / (1 / body.mass + grip * grip / body.inertia), -most, most), pushX = push * nx + drag * tx, pushZ = push * nz + drag * tz;
  body.vx += pushX / body.mass;
  body.vz += pushZ / body.mass;
  body.turn += (rz * pushX - rx * pushZ) / body.inertia;
  return touch;
}
