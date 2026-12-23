import { tierSetting, type QualityTier } from '../quality.ts';
import { holdsLess, ownDevice, SMALL, type Device } from '../small-pictures.ts';

const full = tierSetting<number>([4096, 4096, 1024, 1024, 0]);

export const shadowMapSize = (tier: QualityTier, on: Device = ownDevice()): number => Math.min(full(tier), holdsLess(on) ? SMALL.shadowMapSize : Infinity);
