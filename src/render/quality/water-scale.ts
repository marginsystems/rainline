import { tierSetting } from '../quality.ts';

export const waterScale = tierSetting<number>([1, 0.4, 0.25, 0.17, 0.13]);
