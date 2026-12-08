import { tierSetting } from '../quality.ts';

export const shadowMapSize = tierSetting<number>([2048, 2048, 1024, 1024, 0]);
