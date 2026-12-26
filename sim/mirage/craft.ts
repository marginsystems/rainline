import type { CarInput } from '../car.ts';
import { clamp, damp, lerp, smoothstep } from '../math.ts';
import { channelHalf, flightHeight, SEA_LEVEL, SKY } from './sky-way.ts';

export type CraftKind = 'car' | 'plane' | 'boat';

export interface CraftParts {
  wheels: number;
  tail: number;
  wings: number;
  jet: number;
  hull: number;
}

type Span = readonly [number, number];

export const CRAFT_PARTS: Readonly<Record<keyof CraftParts, { readonly out: Span; readonly back: Span }>> = {
  wheels: { out: [SKY.leaps + 2, SKY.leaps + 31], back: [SKY.wheels - 40, SKY.wheels - 12] },
  tail: { out: [SKY.leaps - 2, SKY.leaps + 64], back: [SKY.wheels + 8, SKY.wheels + 54] },
  wings: { out: [SKY.leaps - 1, SKY.leaps + 56], back: [SKY.splashes - 64, SKY.splashes - 18] },
  jet: { out: [SKY.leaps + 1, SKY.leaps + 43], back: [SKY.wheels + 2, SKY.wheels + 44] },
  hull: { out: [SKY.splashes - 72, SKY.splashes - 16], back: [SKY.wheels - 16, SKY.wheels + 26] },
};

export const FLY = {
  speed: 60,
  boost: 72,
  coast: 53,
  brake: 46,
  speedRate: 1.15,
  drift: 25,
  driftRate: 3,
  turnBack: 2.4,
  wingRoom: 4.4,
  bodyRoom: 1.2,
  spring: 20,
  damper: 8.6,
  climbMost: 34,
  bankPerPull: 0.052,
  bankMost: 0.72,
  bankSteer: 0.62,
  bankDrift: 0.2,
  bankRate: 5.2,
  pitchShare: 0.82,
  pitchRate: 9,
  crab: 0.62,
  tightest: 0.3,
  gravity: 9.81,
  driesRate: 8,
  thrust: { idle: 0.35, throttle: 0.35, rate: 6 },
  roll: { from: 0.3, seconds: 0.95, drift: 9 },
} as const;

export const FLOAT = {
  speed: 46,
  boost: 57,
  coast: 30,
  speedRate: 0.95,
  coastRate: 0.42,
  brakeRate: 1.5,
  driftShare: 0.34,
  driftRate: 2.6,
  crab: 1.3,
  lead: 0.09,
  rides: [-0.42, 0.12],
  planes: [12, 46],
  spring: 46,
  damper: 7.4,
  chop: [[0.05, 27, 0.7], [0.07, 63, 0.31]],
  slap: 1.2,
  bow: 0.0925,
  bowFrom: [6, 30],
  pitchShare: 0.9,
  pitchRate: 7,
  pitchSpeed: 12,
  thrust: { throttle: 0.6, rate: 6 },
  leanPerPull: 0.011,
  leanMost: 0.24,
  leanSteer: 0.17,
  leanRate: 5,
  splashFade: 1.7,
  splashLeast: 1.6,
  splashDrag: 2.4,
  dragFrom: 0.7,
  dry: 0.4,
  wetRate: 14,
  slam: 0.34,
  clear: 0.5,
  forward: 3,
} as const;

export const SPECK = 1e-6;

export interface Craft {
  kind: CraftKind;
  lead: number;
  y: number;
  climb: number;
  pitch: number;
  roll: number;
  spin: number;
  thrust: number;
  afloat: number;
  splash: number;
  readonly parts: CraftParts;
}

export interface CraftPlace {
  along: number;
  lateral: number;
  speed: number;
  drift: number;
}

export const freshParts = (): CraftParts => ({ wheels: 0, tail: 0, wings: 0, jet: 0, hull: 0 });
export const createCraft = (): Craft => ({ kind: 'car', lead: 0, y: 0, climb: 0, pitch: 0, roll: 0, spin: 0, thrust: 0, afloat: 0, splash: 0, parts: freshParts() });
export const isAloft = (craft: Pick<Craft, 'kind'> | null | undefined): boolean => craft != null && craft.kind !== 'car';
export const craftKindAt = (along: number): CraftKind => (along < SKY.leaps || along >= SKY.wheels ? 'car' : along < SKY.splashes ? 'plane' : 'boat');

const across = (along: number, [from, to]: Span): number => clamp((along - from) / (to - from), 0, 1);

export function craftParts(along: number, into: CraftParts): CraftParts {
  for (const part of ['wheels', 'tail', 'wings', 'jet', 'hull'] as const) into[part] = across(along, CRAFT_PARTS[part].out) * (1 - across(along, CRAFT_PARTS[part].back));
  return into;
}

export function clearParts(into: CraftParts): CraftParts {
  into.wheels = into.tail = into.wings = into.jet = into.hull = 0;
  return into;
}

export const craftRoom = (along: number, wings: number): number => channelHalf(along) - lerp(FLY.bodyRoom, FLY.wingRoom, wings);

export function heldDrift(drift: number, lateral: number, room: number, turnBack: number): number {
  return clamp(drift, (-room - lateral) * turnBack, (room - lateral) * turnBack);
}

export const chopAt = (along: number, lateral: number): number => FLOAT.chop.reduce((sum, [height, metres, slant]) => sum + height * Math.sin((along + lateral * slant) * Math.PI * 2 / metres), 0);

export const chopSlope = (along: number, lateral: number): number => (chopAt(along + 1, lateral) - chopAt(along - 1, lateral)) / 2;

export const seaRide = (speed: number): number => SEA_LEVEL + lerp(FLOAT.rides[0], FLOAT.rides[1], smoothstep(FLOAT.planes[0], FLOAT.planes[1], speed));

const pulled = (speed: number, curvature: number): number => speed * speed * curvature / FLY.gravity;

export function glide(place: CraftPlace, curvature: number, dt: number): void {
  place.along += place.speed / Math.max(FLY.tightest, 1 - place.lateral * curvature) * dt;
  place.lateral += place.drift * dt;
}

export function stepPlane(craft: Craft, place: CraftPlace, curvature: number, input: CarInput, boosting: boolean, dt: number): void {
  const { roll, thrust } = FLY, wish = boosting ? FLY.boost : input.brake > 0 ? lerp(FLY.speed, FLY.brake, input.brake) : lerp(FLY.coast, FLY.speed, input.throttle);
  place.speed = damp(place.speed, wish, FLY.speedRate, dt);
  if (craft.spin === 0 && input.handbrake && Math.abs(input.steer) > roll.from && craft.parts.wings === 1) craft.spin = Math.sign(input.steer) * Number.EPSILON;
  if (craft.spin !== 0) {
    craft.spin += Math.sign(craft.spin) * dt / roll.seconds;
    if (Math.abs(craft.spin) >= 1) craft.spin = 0;
  }
  const rolling = Math.sign(craft.spin) * Math.sin(Math.min(1, Math.abs(craft.spin)) * Math.PI) * roll.drift;
  const wanted = heldDrift(input.steer * FLY.drift + rolling, place.lateral, craftRoom(place.along, craft.parts.wings), FLY.turnBack);
  const before = place.drift;
  place.drift = damp(place.drift, wanted, FLY.driftRate, dt);
  const height = flightHeight(place.along), rise = (flightHeight(place.along + 1) - height) * place.speed;
  craft.climb = clamp(craft.climb + ((height - craft.y) * FLY.spring + (rise - craft.climb) * FLY.damper) * dt, -FLY.climbMost, FLY.climbMost);
  craft.y += craft.climb * dt;
  const turning = clamp(pulled(place.speed, curvature) * FLY.bankPerPull * FLY.gravity, -FLY.bankMost, FLY.bankMost), pulling = clamp((place.drift - before) / Math.max(dt, SPECK) / FLY.drift, -1, 1) * FLY.bankDrift;
  craft.roll = damp(craft.roll, -(turning + input.steer * FLY.bankSteer + pulling) * craft.parts.wings, FLY.bankRate, dt);
  craft.pitch = damp(craft.pitch, -Math.atan2(craft.climb, place.speed) * FLY.pitchShare, FLY.pitchRate, dt);
  craft.thrust = damp(craft.thrust, (boosting ? 1 : thrust.idle + input.throttle * thrust.throttle) * craft.parts.jet, thrust.rate, dt);
  craft.afloat = damp(craft.afloat, 0, FLY.driesRate, dt);
  craft.splash = damp(craft.splash, 0, FLOAT.splashFade, dt);
}

export function stepBoat(craft: Craft, place: CraftPlace, curvature: number, floor: number, input: CarInput, boosting: boolean, dt: number): void {
  const wish = input.brake > 0 ? 0 : boosting ? FLOAT.boost : lerp(FLOAT.coast, FLOAT.speed, input.throttle);
  place.speed = Math.max(FLOAT.forward, damp(place.speed, wish, input.brake > 0 ? FLOAT.brakeRate * input.brake : input.throttle > 0 || boosting ? FLOAT.speedRate : FLOAT.coastRate, dt));
  place.speed = Math.max(FLOAT.forward, place.speed - craft.splash * FLOAT.splashDrag * smoothstep(FLOAT.speed * FLOAT.dragFrom, FLOAT.speed, place.speed) * dt);
  const wanted = heldDrift(input.steer * place.speed * FLOAT.driftShare, place.lateral, craftRoom(place.along, craft.parts.wings), FLY.turnBack);
  place.drift = damp(place.drift, wanted, FLOAT.driftRate, dt);
  const planing = smoothstep(FLOAT.planes[0], FLOAT.planes[1], place.speed), level = Math.max(floor, seaRide(place.speed) + chopAt(place.along, place.lateral) * planing), under = level - craft.y, wet = smoothstep(-FLOAT.clear, 0, under);
  const falling = -craft.climb;
  craft.climb += (under > 0 ? under * FLOAT.spring - craft.climb * FLOAT.damper : -FLY.gravity * (1 - wet) + under * FLOAT.spring * wet - craft.climb * FLOAT.damper * wet) * dt;
  if (under > 0 && craft.afloat < FLOAT.dry && falling > FLOAT.splashLeast) {
    craft.splash = Math.max(craft.splash, falling);
    craft.climb *= FLOAT.slam;
  }
  craft.y = Math.max(floor, craft.y + craft.climb * dt);
  craft.afloat = damp(craft.afloat, wet, FLOAT.wetRate, dt);
  craft.splash = damp(craft.splash, 0, FLOAT.splashFade, dt);
  const bow = FLOAT.bow * smoothstep(FLOAT.bowFrom[0], FLOAT.bowFrom[1], place.speed) + chopSlope(place.along, place.lateral) * FLOAT.slap * planing * wet, pull = clamp(pulled(place.speed, curvature) * FLOAT.leanPerPull * FLY.gravity, -FLOAT.leanMost, FLOAT.leanMost);
  craft.pitch = damp(craft.pitch, -Math.atan2(craft.climb, Math.max(place.speed, FLOAT.pitchSpeed)) * FLOAT.pitchShare - bow, FLOAT.pitchRate, dt);
  craft.roll = damp(craft.roll, -(pull + input.steer * FLOAT.leanSteer), FLOAT.leanRate, dt);
  craft.thrust = damp(craft.thrust, (boosting ? 1 : input.throttle * FLOAT.thrust.throttle) * craft.parts.jet, FLOAT.thrust.rate, dt);
  craft.spin = 0;
}
