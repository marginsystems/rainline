import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import type { CraftKind, CraftParts } from '../../sim/mirage/craft.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { slamWeight } from '../camera/road-moments.ts';
import { DRAWBRIDGE } from '../world/mirage/draw-plan.ts';
import { HEAVE, settledAt } from '../world/mirage/heave.ts';
import type { LoopSound, ShotSound } from './sounds.ts';
import type { CourseSound } from './surroundings.ts';

export const CRAFT_LOOPS = [
  'craft-jet-loop', 'craft-air-loop', 'craft-boat-loop', 'craft-water-loop', 'craft-spray-loop', 'craft-servo-loop', 'craft-rise-loop', 'craft-pour-loop',
] as const satisfies readonly LoopSound[];

export type CraftLoop = (typeof CRAFT_LOOPS)[number];
export const MACHINE_LOOPS: ReadonlySet<LoopSound> = new Set<LoopSound>(['craft-jet-loop', 'craft-boat-loop', 'craft-servo-loop']);

const PARTS = ['wheels', 'tail', 'wings', 'jet', 'hull'] as const;

export const CRAFT_SOUND = {
  slowPitch: 0.32,
  fastest: 1.1,
  jet: { gain: 0.82, power: 0.76, rate: [0.82, 1.15], drowns: [SKY.splashes - 2, SKY.splashes + 28] },
  air: { gain: 0.46, power: 1.6, top: 84, rate: [0.78, 1.18], dive: 0.4, diveClimb: 24, diveRate: 0.3, afloat: 0.3 },
  boat: { gain: 0.57, idle: 0.42, pushed: 0.7, going: 0.45, comes: [SKY.splashes + 3, SKY.splashes + 58], goes: [SKY.wheels - 6, SKY.wheels + 44], top: 63, rate: [0.74, 1.16], thrust: 0.1, hop: 0.16 },
  water: { gain: 0.31, power: 0.9, clear: 0.45, rate: [0.8, 1.12] },
  spray: { gain: 0.3, power: 1.8, clear: 0.6, rate: [0.86, 1.1] },
  servo: { gain: 0.33, rate: [0.8, 1.26], share: { wheels: 0.6, tail: 0.75, wings: 1, jet: 0.6, hull: 0.9 } },
  rise: { gain: 1.5, reach: 95, fades: [12, 24], rate: [0.9, 1.06] },
  pour: { gain: 0.62, late: 10, fades: [22, 74] },
  waves: { fork: { ...HEAVE.waves.deck, last: 1322 }, slip: { ...HEAVE.waves.slip, last: 2265 } },
  lock: { gain: 1.1, early: 4, reach: 170 },
  clank: { every: 9.1, gain: 0.34, rate: [0.6, 0.74], turns: 0.618, pan: 0.16 },
  latch: { gain: { wheels: 0.42, tail: 0.36, wings: 0.68, jet: 0.32, hull: 0.62 }, open: { wheels: 1.12, tail: 1.2, wings: 0.94, jet: 1.28, hull: 0.96 }, shut: 0.86, side: { wheels: 0, tail: 0.12, wings: -0.12, jet: 0.05, hull: 0 }, jump: 0.5 },
  splash: { gain: 1.5, from: 0.5, rate: [1.12, 0.94] },
  slam: { gain: 0.95, rate: [1.2, 0.86] },
  towers: { gain: 0.2, rate: 0.72, pan: 0.85 },
  bite: { gain: 0.42, rate: 0.84 },
  longest: 24,
} as const;

export interface CraftVoice {
  volume: number;
  rate: number;
}

export interface CraftMix {
  own: number;
  readonly voices: Readonly<Record<CraftLoop, CraftVoice>>;
}

const voice = (): CraftVoice => ({ volume: 0, rate: 1 });

export const createCraftMix = (): CraftMix => ({
  own: 1,
  voices: {
    'craft-jet-loop': voice(), 'craft-air-loop': voice(), 'craft-boat-loop': voice(), 'craft-water-loop': voice(), 'craft-spray-loop': voice(), 'craft-servo-loop': voice(), 'craft-rise-loop': voice(), 'craft-pour-loop': voice(),
  },
});

const WAVE_NAMES = ['fork', 'slip'] as const;
type WaveName = (typeof WAVE_NAMES)[number];
export const waveDone = (name: WaveName): number => settledAt(CRAFT_SOUND.waves[name], CRAFT_SOUND.waves[name].last);
export const locksAt = (name: WaveName): number => (name === 'fork' ? DRAWBRIDGE.falls[1] : waveDone(name) - CRAFT_SOUND.lock.early);

export function sectionsLocked(name: WaveName, led: number): number {
  const { trigger, rate, flipMetres, from, last } = CRAFT_SOUND.waves[name], { every } = CRAFT_SOUND.clank;
  return clamp(Math.floor(((led - trigger) * rate - flipMetres) / every) + 1, 0, Math.floor((last - from) / every) + 1);
}

function awayAt(name: WaveName, station: number, led: number): number {
  const { from, trigger, rate, last } = CRAFT_SOUND.waves[name];
  return Math.max(0, Math.min(last, from + (led - trigger) * rate) - station);
}

function moving(name: WaveName, station: number, led: number, late: number, [comes, goes]: readonly [number, number]): number {
  const from = CRAFT_SOUND.waves[name].trigger + late, done = waveDone(name), { reach } = CRAFT_SOUND.rise;
  return smoothstep(from, from + comes, led) * (1 - smoothstep(done, done + goes, led)) * reach / (reach + awayAt(name, station, led));
}

const ledBy = (course: CourseSound | undefined): number => (course?.station ?? 0) + Math.max(0, course?.ahead ?? 0);

export function createWaveFront(): (course: CourseSound | undefined) => number {
  let station = Number.NaN, led = Number.NaN;
  return (course) => {
    const now = ledBy(course), steady = course !== undefined && Math.abs(course.station - station) <= CRAFT_SOUND.longest;
    led = steady ? Math.max(led, now) : now;
    station = course?.station ?? Number.NaN;
    return led;
  };
}

export function partsMoving(parts: CraftParts): number {
  const { share } = CRAFT_SOUND.servo;
  let most = 0;
  for (const part of PARTS) most = Math.max(most, 4 * parts[part] * (1 - parts[part]) * share[part]);
  return most;
}

function set(into: CraftVoice, volume: number, rate: number): void {
  into.volume = volume;
  into.rate = rate;
}

export function mixCraft(course: CourseSound | undefined, speed: number, into: CraftMix, led = ledBy(course)): CraftMix {
  const { voices } = into, { jet, air, boat, water, spray, servo, rise, pour, slowPitch, fastest } = CRAFT_SOUND, craft = course?.craft, station = course?.station ?? 0, slow = 1 - slowPitch * (1 - (course?.pace ?? 1));
  const lead = clamp(craft?.lead ?? 0, 0, 1), thrust = clamp(craft?.thrust ?? 0, 0, 1), afloat = clamp(craft?.afloat ?? 0, 0, 1), fast = clamp(speed / air.top, 0, fastest), going = clamp(speed / boat.top, 0, fastest);
  const drowned = smoothstep(...jet.drowns, station), sailing = craft ? smoothstep(...boat.comes, station) * (1 - smoothstep(...boat.goes, station)) : 0;
  into.own = 1 - lead;
  set(voices['craft-jet-loop'], jet.gain * thrust ** jet.power * (1 - drowned), lerp(...jet.rate, thrust) * slow);
  const diving = 1 + air.dive * clamp(-(craft?.climb ?? 0) / air.diveClimb, 0, 1) * (1 - drowned);
  set(voices['craft-air-loop'], air.gain * lead * fast ** air.power * diving * lerp(1, air.afloat, sailing), lerp(...air.rate, fast) * diving ** air.diveRate * slow);
  set(voices['craft-boat-loop'], boat.gain * sailing * lerp(boat.idle, 1, clamp(thrust * boat.pushed + going * boat.going, 0, 1)), (lerp(...boat.rate, Math.min(1, going)) + boat.thrust * thrust + boat.hop * (1 - afloat) * sailing) * slow);
  set(voices['craft-water-loop'], water.gain * sailing * going ** water.power * lerp(water.clear, 1, afloat), lerp(...water.rate, Math.min(1, going)) * slow);
  set(voices['craft-spray-loop'], spray.gain * sailing * going ** spray.power * lerp(spray.clear, 1, afloat), lerp(...spray.rate, Math.min(1, going)) * slow);
  const turning = craft ? partsMoving(craft.parts) : 0;
  set(voices['craft-servo-loop'], servo.gain * turning, lerp(...servo.rate, turning) * slow);
  let rising = 0, pouring = 0;
  if (course) for (const name of WAVE_NAMES) {
    rising = Math.max(rising, moving(name, station, led, 0, rise.fades));
    pouring = Math.max(pouring, moving(name, station, led, pour.late, pour.fades));
  }
  set(voices['craft-rise-loop'], rise.gain * rising, lerp(...rise.rate, rising));
  set(voices['craft-pour-loop'], pour.gain * pouring, 1);
  return into;
}

export type CraftPlay = (name: ShotSound, volume: number, rate: number, pan: number) => void;

export interface CraftEvents {
  forget(): void;
  step(course: CourseSound, play: CraftPlay, passing: (gain: number, rate: number, pan: number) => void, led?: number): void;
}

export function createCraftEvents(): CraftEvents {
  const held: CraftParts = { wheels: 0, tail: 0, wings: 0, jet: 0, hull: 0 };
  let station = Number.NaN, front = Number.NaN, splash = Number.NaN, kind: CraftKind = 'car';
  return {
    forget() {
      station = front = splash = Number.NaN;
    },
    step(course, play, passing, led = ledBy(course)) {
      const { latch, lock, clank, splash: big, slam, towers, bite, longest } = CRAFT_SOUND, { craft } = course, moved = course.station - station, near = moved > 0 && moved <= longest, crossed = (mark: number): boolean => near && station < mark && course.station >= mark;
      if (Math.abs(moved) <= longest && led - front <= longest) for (const name of WAVE_NAMES) {
        const mark = locksAt(name), carries = lock.reach / (lock.reach + awayAt(name, course.station, led)), section = sectionsLocked(name, led);
        if (section > sectionsLocked(name, front)) play('craft-latch', clank.gain * carries, lerp(...clank.rate, section * clank.turns % 1), section % 2 === 0 ? clank.pan : -clank.pan);
        if (front < mark && led >= mark) play('craft-lock', lock.gain * carries, 1, 0);
      }
      if (craft) {
        for (const part of PARTS) {
          const now = craft.parts[part], before = held[part], small = near && Math.abs(now - before) < latch.jump, name = part === 'hull' ? 'craft-hull' : 'craft-latch';
          if (small && now === 1 && before < 1) play(name, latch.gain[part], latch.open[part], latch.side[part]);
          else if (small && now === 0 && before > 0) play(name, latch.gain[part], latch.open[part] * latch.shut, latch.side[part]);
          held[part] = now;
        }
        const weight = Number.isFinite(splash) ? slamWeight(craft.splash - splash) : 0;
        if (weight > 0) play('craft-slam', slam.gain * Math.min(1, weight), lerp(...slam.rate, Math.min(1, weight)), 0);
        if (weight > big.from) play('craft-splash', big.gain * Math.min(1, weight), lerp(...big.rate, Math.min(1, weight)), 0);
        if (near && kind === 'boat' && craft.kind === 'car') play('tyre-chirp', bite.gain, bite.rate, 0);
        splash = craft.splash;
        kind = craft.kind;
        if (crossed(SKY.crosses)) for (const side of [-1, 1]) passing(towers.gain, towers.rate, side * towers.pan);
      } else {
        splash = Number.NaN;
        kind = 'car';
      }
      station = course.station;
      front = led;
    },
  };
}
