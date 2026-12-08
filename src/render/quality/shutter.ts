import { tierSetting } from '../quality.ts';

export const shutter = tierSetting<boolean>([true, true, false, false, false]);
