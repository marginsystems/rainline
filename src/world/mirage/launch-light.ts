import { glslNumber as n, glslVector as v } from './glsl.ts';

export const LAUNCH_LIGHT = {
  tint: [0.9, 0.66, 0.405],
  reach: 190,
  rise: { from: 12, metres: 46, left: 0.22, follows: 0.45 },
} as const;

const { tint, reach, rise } = LAUNCH_LIGHT;

export const lightFall = (way: string, metres: number): string => `(1.0 + dot(${way}, ${way}) / ${n(metres ** 2)})`;

export const launchLight = (way: string): string => `${v(tint)} * mix(${n(rise.left)}, 1.0, exp(-max(vMirage.y - ${n(rise.from)} - max(uBlazeAt.y, 0.0) * ${n(rise.follows)}, 0.0) / ${n(rise.metres)})) / ${lightFall(way, reach)}`;
