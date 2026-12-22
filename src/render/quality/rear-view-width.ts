import { tierSetting } from '../quality.ts';

export const rearViewWidth = tierSetting<number>([640, 512, 384, 256, 192]);
