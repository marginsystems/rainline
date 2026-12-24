import { crashedLately } from './graphics-recovery.ts';
import { holdsLess, ownDevice, SMALL, type Device } from './small-pictures.ts';

export type TierLevel = 0 | 1 | 2 | 3 | 4;

export type PerTier<T> = readonly [T, T, T, T, T];

export interface QualityTier {
  readonly name: string;
  readonly level: TierLevel;
  readonly pixelBudget: number;
  readonly maxPixelRatio: number;
}

export const NATIVE_PIXEL_BUDGET = 9_600_000;

export const QUALITY_TIERS: PerTier<QualityTier> = [
  { name: 'Ultra', level: 0, pixelBudget: 7680 * 4320, maxPixelRatio: 4 },
  { name: 'High', level: 1, pixelBudget: NATIVE_PIXEL_BUDGET, maxPixelRatio: 2 },
  { name: 'Medium', level: 2, pixelBudget: NATIVE_PIXEL_BUDGET, maxPixelRatio: 2 },
  { name: 'Low', level: 3, pixelBudget: 2_500_000, maxPixelRatio: 1.5 },
  { name: 'Minimum', level: 4, pixelBudget: 1_100_000, maxPixelRatio: 1 },
];

export function tierSetting<T>(values: PerTier<T>): (tier: QualityTier) => T {
  return (tier) => values[tier.level];
}

export const START_LEVEL = 0;
export const LEVELS_AFTER_CRASH = 2;
export const startLevel = (on: Device = ownDevice(), crashed = crashedLately()): number => (holdsLess(on) ? SMALL.startLevel : START_LEVEL) + (crashed ? LEVELS_AFTER_CRASH : 0);
export const screenPixelRatio = (ratio: number, on: Device = ownDevice()): number => (on.touch ? Math.min(ratio, SMALL.pixelRatio) : ratio);
export const MIN_PIXEL_RATIO = 0.6;
export const PIXEL_RATIO_QUANTUM = 1 / 16;

export function tierAt(level: number): QualityTier {
  const tier = QUALITY_TIERS[Math.min(Math.max(level, 0), QUALITY_TIERS.length - 1)];
  if (!tier) throw new Error('no quality tiers');
  return tier;
}

export function budgetedPixelRatio(tier: QualityTier, devicePixelRatio: number, cssWidth: number, cssHeight: number): number {
  const fromBudget = Math.sqrt(tier.pixelBudget / Math.max(1, cssWidth * cssHeight));
  const ratio = Math.min(devicePixelRatio, tier.maxPixelRatio, fromBudget);
  if (tier.level === 0) return ratio;
  return Math.max(MIN_PIXEL_RATIO, Math.floor(ratio / PIXEL_RATIO_QUANTUM) * PIXEL_RATIO_QUANTUM);
}

export const GOVERNOR = {
  windowMs: 1000,
  warmupMs: 4000,
  ignoreFramesLongerThanMs: 250,
  longFramesThatCount: 4,
  targetMs: 1000 / 60,
  slowSlack: 1.15,
  goodSlack: 1.04,
  slowWindowsToDrop: 2,
  goodWindowsToRaise: 8,
  maxGoodWindowsToRaise: 128,
  failedRaiseWithinWindows: 12,
  headroomSlack: 0.8,
  headroomWindowsToRaise: 3,
  headroomBlockedWindowsAfterFailedRaise: 30,
  gainWindows: 2,
  minGainShare: 0.1,
  firstNoGainLockWindows: 60,
  maxNoGainLockWindows: 480,
} as const;

export const OPENING = { pictures: 3, steps: [{ overMs: 900, level: 4 }, { overMs: 350, level: 3 }, { overMs: 140, level: 2 }] } as const;

export async function openingLevel(level: number, pictureMs: () => Promise<number>): Promise<number> {
  const [worst] = OPENING.steps;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < OPENING.pictures; i++) {
    const took = await pictureMs();
    best = Math.min(best, took);
    if (took > worst.overMs || OPENING.steps.every(({ overMs }) => best <= overMs)) break;
  }
  return Math.max(level, OPENING.steps.find(({ overMs }) => best > overMs)?.level ?? 0);
}

export interface QualityGovernor {
  level: number;
  auto: boolean;
  fps: number;
  longFrames: number;
  warmupMs: number;
  frames: number[];
  elapsedMs: number;
  slowWindows: number;
  goodWindows: number;
  windowsSinceRaise: number;
  raiseAfter: number;
  headroomWindows: number;
  headroomBlockedWindows: number;
  beforeDropMs: number | null;
  windowsSinceDrop: number;
  dropLockedWindows: number;
  noGainLock: number;
}

export const createQualityGovernor = (level: number = startLevel()): QualityGovernor => ({
  level, auto: true, fps: 0, longFrames: 0, warmupMs: GOVERNOR.warmupMs, frames: [], elapsedMs: 0,
  slowWindows: 0, goodWindows: 0, windowsSinceRaise: Number.POSITIVE_INFINITY, raiseAfter: GOVERNOR.goodWindowsToRaise, headroomWindows: 0, headroomBlockedWindows: 0,
  beforeDropMs: null, windowsSinceDrop: 0, dropLockedWindows: 0, noGainLock: GOVERNOR.firstNoGainLockWindows,
});

export async function fitLevel(governor: QualityGovernor, pictureMs: () => Promise<number>, apply: () => void): Promise<void> {
  if (!governor.auto) return;
  const level = await openingLevel(governor.level, pictureMs);
  if (level === governor.level) return;
  governor.level = level;
  apply();
  await pictureMs();
}

export function setManualLevel(governor: QualityGovernor, level: number | null): void {
  governor.auto = level === null;
  if (level !== null) governor.level = Math.min(Math.max(level, 0), QUALITY_TIERS.length - 1);
  governor.slowWindows = 0;
  governor.goodWindows = 0;
  governor.headroomWindows = 0;
  governor.beforeDropMs = null;
}

export function observeFrame(governor: QualityGovernor, frameMs: number): boolean {
  if (!(frameMs > 0)) return false;
  governor.longFrames = frameMs > GOVERNOR.ignoreFramesLongerThanMs ? governor.longFrames + 1 : 0;
  if (governor.longFrames > 0 && governor.longFrames < GOVERNOR.longFramesThatCount) return false;
  governor.frames.push(frameMs);
  governor.elapsedMs += frameMs;
  if (governor.elapsedMs < GOVERNOR.windowMs) return false;
  const sorted = governor.frames.sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 2)] ?? governor.elapsedMs / sorted.length;
  governor.fps = (1000 * sorted.length) / governor.elapsedMs;
  governor.frames = [];
  governor.elapsedMs = 0;
  if (governor.warmupMs > 0) {
    governor.warmupMs -= GOVERNOR.windowMs;
    return false;
  }
  if (!governor.auto) return false;

  const target = GOVERNOR.targetMs;
  governor.windowsSinceRaise += 1;
  governor.slowWindows = typical > target * GOVERNOR.slowSlack ? governor.slowWindows + 1 : 0;
  governor.goodWindows = typical < target * GOVERNOR.goodSlack ? governor.goodWindows + 1 : 0;
  governor.headroomBlockedWindows = Math.max(0, governor.headroomBlockedWindows - 1);
  governor.headroomWindows = typical < target * GOVERNOR.headroomSlack && governor.headroomBlockedWindows === 0 ? governor.headroomWindows + 1 : 0;
  governor.dropLockedWindows = Math.max(0, governor.dropLockedWindows - 1);
  if (governor.beforeDropMs !== null) {
    governor.windowsSinceDrop += 1;
    if (governor.windowsSinceDrop >= GOVERNOR.gainWindows) {
      const gained = typical <= governor.beforeDropMs * (1 - GOVERNOR.minGainShare);
      governor.beforeDropMs = null;
      if (!gained) {
        governor.level -= 1;
        governor.dropLockedWindows = governor.noGainLock;
        governor.noGainLock = Math.min(GOVERNOR.maxNoGainLockWindows, governor.noGainLock * 2);
        governor.slowWindows = 0;
        governor.goodWindows = 0;
        governor.headroomWindows = 0;
        return true;
      }
    }
  }
  if (governor.slowWindows >= GOVERNOR.slowWindowsToDrop && governor.level < QUALITY_TIERS.length - 1 && governor.dropLockedWindows === 0) {
    governor.beforeDropMs = typical;
    governor.windowsSinceDrop = 0;
    if (governor.windowsSinceRaise <= GOVERNOR.failedRaiseWithinWindows) {
      governor.raiseAfter = Math.min(GOVERNOR.maxGoodWindowsToRaise, governor.raiseAfter * 2);
      governor.headroomBlockedWindows = GOVERNOR.headroomBlockedWindowsAfterFailedRaise;
    }
    governor.level += 1;
    governor.slowWindows = 0;
    governor.goodWindows = 0;
    governor.headroomWindows = 0;
    return true;
  }
  const raise = governor.goodWindows >= governor.raiseAfter || governor.headroomWindows >= GOVERNOR.headroomWindowsToRaise;
  if (raise && governor.level > 0) {
    governor.level -= 1;
    governor.goodWindows = 0;
    governor.headroomWindows = 0;
    governor.windowsSinceRaise = 0;
    return true;
  }
  return false;
}
