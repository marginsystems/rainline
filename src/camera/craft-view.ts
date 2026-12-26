import { clamp, damp, lerp, smoothstep } from '../../sim/math.ts';
import type { Craft } from '../../sim/mirage/craft.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import type { Route } from '../road-route.ts';
import { stepSpring, type SpringState } from '../ui-spring.ts';

type Span = readonly [number, number];

export interface CraftShot {
  distance: number;
  height: number;
  side: number;
  aim: number;
  ahead: number;
  look: number;
  turn: number;
  fov: number;
}

interface Scene extends Readonly<CraftShot> {
  readonly from: Span;
  readonly until: Span;
}

export const CRAFT_SCENES = {
  air: { from: [SKY.leaps - 2, SKY.leaps + 58], until: [SKY.splashes - 34, SKY.splashes + 18], distance: 4.3, height: 0.7, side: 0, aim: 0, ahead: 5.6, look: 0.5, turn: 0.17, fov: 4 },
  unfold: { from: [SKY.leaps - 36, SKY.leaps + 20], until: [SKY.leaps + 44, SKY.leaps + 104], distance: 1.4, height: 1.5, side: -2.9, aim: 0.8, ahead: 3.4, look: 0.5, turn: 0, fov: -1.5 },
  towers: { from: [SKY.crosses - 130, SKY.crosses - 56], until: [SKY.crosses + 2, SKY.crosses + 58], distance: 1.1, height: 1.25, side: 0, aim: 0, ahead: 3, look: -0.5, turn: 0.05, fov: 8 },
  sea: { from: [SKY.splashes - 14, SKY.splashes + 30], until: [SKY.wheels - 6, SKY.wheels + 44], distance: 0.7, height: -0.28, side: 0, aim: 0, ahead: 3.4, look: 0.1, turn: 0, fov: 5 },
  slip: { from: [SKY.wheels - 34, SKY.wheels + 4], until: [SKY.wheels + 24, SKY.wheels + 66], distance: 0.9, height: 0.75, side: -2.1, aim: 0.3, ahead: 0, look: -0.1, turn: 0, fov: -3 },
  crest: { from: [SKY.closes - 58, SKY.closes - 14], until: [SKY.closes + 12, SKY.closes + 78], distance: 0.6, height: 0.2, side: 0, aim: 0, ahead: 2, look: 0.25, turn: 0, fov: 3 },
} as const satisfies Record<string, Scene>;

export const CRAFT_VIEW = {
  slow: {
    unfold: { most: 0.45, down: [SKY.leaps + 1, SKY.leaps + 12], up: [SKY.leaps + 31, SKY.leaps + 52] },
    towers: { most: 0.2, down: [SKY.crosses - 86, SKY.crosses - 56], up: [SKY.crosses - 14, SKY.crosses + 18] },
    slip: { most: 0.3, down: [SKY.wheels - 16, SKY.wheels - 4], up: [SKY.wheels + 14, SKY.wheels + 34] },
    fast: [28, 42],
  },
  bank: { air: 0.38, sea: 0.34, most: 0.3, spin: 0.55, spring: { response: 0.62, dampingFraction: 1 } },
  slope: { climb: 0.55, most: 0.36, sea: 0.3, level: [SKY.splashes - 52, SKY.splashes + 4], left: 0.5, rate: 4.4 },
  float: { air: 14, sea: 5 },
  upright: { aspect: [1.5, 0.46], distance: 4.1, height: 0.9, fov: 8, side: 0.7, aim: -1.5 },
  thumbs: { aim: -1.9, look: -2.4 },
  drift: { waves: [[0.83, 0, 0.6], [1.61, 1.9, 0.4]], side: 0.3, lift: 0.2, liftRate: 1.37 },
  spray: { full: 9, up: 17, down: 1.5 },
  clearance: 0.85,
  softFloor: 0.7,
} as const;

export interface CraftView {
  readonly shot: Readonly<CraftShot>;
  readonly lead: number;
  readonly air: number;
  readonly slope: number;
  readonly roll: number;
  readonly spray: number;
  readonly sway: number;
  readonly lift: number;
  floatRate(normal: number): number;
  reset(): void;
  step(route: Route | null, speed: number, aspect: number, seconds: number, dt: number, thumbs?: boolean): void;
}

const { slow } = CRAFT_VIEW;
const SCENES: readonly Scene[] = Object.values(CRAFT_SCENES);

export const sceneShare = (along: number, { from, until }: Pick<Scene, 'from' | 'until'>): number => smoothstep(...from, along) * (1 - smoothstep(...until, along));

const slowed = (along: number, { most, down, up }: { readonly most: number; readonly down: Span; readonly up: Span }): number => most * smoothstep(...down, along) * (1 - smoothstep(...up, along));

export const craftPace = (along: number, speed: number): number => 1 - (slowed(along, slow.unfold) + slowed(along, slow.towers) + slowed(along, slow.slip)) * smoothstep(...slow.fast, speed);

export function craftShot(along: number, aspect: number, into: CraftShot, byThumbs = false): CraftShot {
  const { upright, thumbs } = CRAFT_VIEW, narrow = clamp((upright.aspect[0] - aspect) / (upright.aspect[0] - upright.aspect[1]), 0, 1), tall = narrow * sceneShare(along, CRAFT_SCENES.air), beside = lerp(1, upright.side, narrow), aimed = beside * lerp(byThumbs ? thumbs.aim : 1, upright.aim, narrow);
  into.distance = upright.distance * tall;
  into.height = upright.height * tall;
  into.fov = upright.fov * tall;
  into.side = into.aim = into.ahead = into.turn = 0;
  into.look = byThumbs ? thumbs.look * (1 - narrow) * sceneShare(along, CRAFT_SCENES.air) : 0;
  for (const scene of SCENES) {
    const share = sceneShare(along, scene);
    into.distance += scene.distance * share;
    into.height += scene.height * share;
    into.side += scene.side * share * beside;
    into.aim += scene.side * scene.aim * share * aimed;
    into.turn += scene.turn * share;
    into.ahead += scene.ahead * share;
    into.look += scene.look * share;
    into.fov += scene.fov * share;
  }
  return into;
}

export function craftLean(craft: Craft): number {
  const { air, sea, most, spin } = CRAFT_VIEW.bank, turned = Math.min(1, Math.abs(craft.spin));
  const leaning = craft.roll * lerp(air, sea, craft.afloat) - Math.sign(craft.spin) * Math.sin(turned * Math.PI) * spin * air;
  return most * Math.tanh(leaning * craft.lead / most);
}

export function craftSlope(craft: Craft, along: number, speed: number): number {
  const { climb, most, sea, level, left } = CRAFT_VIEW.slope, path = clamp(craft.climb / Math.max(speed, 1), -most, most);
  return path * (path > 0 ? climb : lerp(1, left, smoothstep(...level, along))) * lerp(1, sea, craft.afloat);
}

export const craftTurn = (craft: Craft): number => craft.roll - Math.sign(craft.spin) * smoothstep(0, 1, Math.abs(craft.spin)) * Math.PI * 2;

export function aboveFloor(height: number, floor: number): number {
  const { softFloor: soft, clearance } = CRAFT_VIEW, least = floor + clearance, over = height - least;
  if (over >= soft) return height;
  return over <= -soft ? least : least + (over + soft) ** 2 / (4 * soft);
}

const drifting = (seconds: number): number => CRAFT_VIEW.drift.waves.reduce((sum, [rate, phase, share]) => sum + Math.sin(seconds * rate + phase) * share, 0);

export function createCraftView(): CraftView {
  const shot: CraftShot = { distance: 0, height: 0, side: 0, aim: 0, ahead: 0, look: 0, turn: 0, fov: 0 }, roll: SpringState = { x: 0, v: 0 };
  let lead = 0, air = 0, afloat = 0, slope = 0, spray = 0, sway = 0, lift = 0, fresh = true;
  const reset = (): void => {
    lead = air = afloat = slope = spray = sway = lift = roll.x = roll.v = 0;
    fresh = true;
  };
  return {
    shot,
    get lead() { return lead; },
    get air() { return air; },
    get slope() { return slope; },
    get roll() { return roll.x; },
    get spray() { return spray; },
    get sway() { return sway; },
    get lift() { return lift; },
    floatRate: (normal) => lerp(lerp(normal, CRAFT_VIEW.float.sea, afloat), CRAFT_VIEW.float.air, air),
    reset,
    step(route, speed, aspect, seconds, dt, thumbs) {
      const craft = route?.craft ?? null, { bank, slope: path, drift, spray: wet } = CRAFT_VIEW;
      craftShot(craft && route ? route.along : 0, aspect, shot, thumbs);
      lead = craft?.lead ?? 0;
      air = craft && route ? sceneShare(route.along, CRAFT_SCENES.air) : 0;
      afloat = (craft?.afloat ?? 0) * lead;
      const lean = craft ? craftLean(craft) : 0, wanted = craft && route ? craftSlope(craft, route.along, speed) : 0, soaked = craft ? clamp(craft.splash / wet.full, 0, 1) : 0;
      if (fresh) {
        slope = wanted;
        roll.x = lean;
      } else {
        slope = damp(slope, wanted, path.rate, dt);
        stepSpring(roll, lean, bank.spring, dt);
      }
      fresh = false;
      spray = damp(spray, soaked, soaked > spray ? wet.up : wet.down, dt);
      sway = drifting(seconds) * drift.side * air;
      lift = drifting(seconds * drift.liftRate + drift.waves[1][1]) * drift.lift * air;
    },
  };
}
