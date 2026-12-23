import { clamp, damp, lerp, smoothstep } from '../../../sim/math.ts';
import { stepSpring, type SpringState } from '../../ui-spring.ts';

export const GRIP = {
  turn: { slow: 2, fast: 0.84, fromKmh: 30, toKmh: 120, pull: 0.95 },
  reach: [-0.92, 1.06],
  most: [-1.3, 1.4],
  lead: 0.34,
  straight: { turn: 0.16, rate: 0.7, off: 0.13 },
  near: 0.11,
  shut: 0.12,
  settle: 16,
  wheel: { response: 0.2, dampingFraction: 1 },
  move: { response: 0.3, dampingFraction: 1 },
  lift: { response: 0.17, dampingFraction: 1 },
} as const;

export type Side = 1 | -1;

export interface Hand {
  readonly side: Side;
  readonly lift: SpringState;
  readonly place: SpringState;
  goal: number;
  slip: number;
  reaching: boolean;
}

export const handAt = (side: Side): Hand => ({ side, lift: { x: 0, v: 0 }, place: { x: 0, v: 0 }, goal: 0, slip: 0, reaching: false });

export const wheelTurn = (steer: number, kmh: number): number => steer * lerp(GRIP.turn.slow, GRIP.turn.fast, smoothstep(GRIP.turn.fromKmh, GRIP.turn.toKmh, kmh));

export const isFree = (hand: Hand): boolean => hand.reaching || hand.lift.x > GRIP.shut;

function letGo(hand: Hand, goal: number, rate: number): void {
  hand.goal = goal;
  hand.reaching = true;
  hand.place.v = rate + hand.slip;
  hand.slip = 0;
}

function hold(hand: Hand, turned: number, dt: number): void {
  const { place, side } = hand, [least, most] = GRIP.most;
  hand.slip = damp(hand.slip, 0, GRIP.settle, dt);
  place.x = side * clamp(side * (place.x + turned + hand.slip * dt), least, most);
}

function reach(hand: Hand, rate: number, dt: number): void {
  stepSpring(hand.place, hand.goal, GRIP.move, dt);
  if (Math.abs(hand.place.x - hand.goal) > GRIP.near) return;
  hand.reaching = false;
  hand.slip = hand.place.v - rate;
}

export class Grip {
  readonly right = handAt(1);
  readonly left = handAt(-1);
  private readonly wheel: SpringState = { x: 0, v: 0 };
  rate = 0;

  get turn(): number {
    return this.wheel.x;
  }

  step(target: number, dt: number): void {
    if (dt <= 0) return;
    const { wheel } = this, { pull } = GRIP.turn, before = wheel.x, wanted = clamp(target, before - pull, before + pull);
    stepSpring(wheel, wanted, GRIP.wheel, dt);
    this.rate = (wheel.x - before) / dt;
    this.move(this.right, this.left, wheel.x - before, target, dt);
    this.move(this.left, this.right, wheel.x - before, target, dt);
  }

  private move(hand: Hand, other: Hand, turned: number, target: number, dt: number): void {
    const { straight } = GRIP, [low, high] = GRIP.reach, lead = Math.abs(target) < straight.turn ? 0 : GRIP.lead;
    if (hand.reaching) reach(hand, this.rate, dt);
    else {
      hold(hand, turned, dt);
      const up = hand.side * hand.place.x, ready = !isFree(hand) && !isFree(other);
      if (ready && (up > high || up < low)) letGo(hand, -hand.side * Math.sign(up) * lead, this.rate);
      else if (ready && Math.abs(this.turn) < straight.turn && Math.abs(this.rate) < straight.rate && Math.abs(up) > straight.off + Math.abs(this.turn)) letGo(hand, 0, this.rate);
    }
    stepSpring(hand.lift, hand.reaching ? 1 : 0, GRIP.lift, dt);
  }
}
