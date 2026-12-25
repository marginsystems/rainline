import { glslNumber as number, glslVector as vector } from './glsl.ts';

interface Streaks {
  readonly repeat: readonly [number, number];
  readonly level: readonly [number, number];
  readonly left: number;
}

export interface Joints {
  readonly from: number;
  readonly every: number;
}

export const WEATHERING = {
  scan: [0.254, 0.235, 0.193],
  darkest: 0.05,
  wall: { calm: 0.72, cloud: [0.44, 1.4], streak: { repeat: [0.137, 0.029], level: [0.11, 0.24], left: 0.76 } },
  gable: { run: [4.3, 0.1], runs: [0.5, 0.95], left: 0.68, patch: [0.21, 0.27], edge: [0.6, 0.64], fresh: 1.16 },
  stone: 0.72,
  cast: { calm: 0.82, spread: 0.17, cloud: [0.53, 1.48], streak: { repeat: [0.13, 0.045], level: [0.11, 0.24], left: 0.76 }, line: 0.014, dark: 0.5, tone: [0.92, 0.16], low: 1.3, lifts: { from: 0.925, every: 2.6 }, glare: { held: 1.5, up: [1, 2.6] } },
} as const;

const { scan, darkest, gable, cast } = WEATHERING, span = (values: readonly number[]): string => values.map(number).join(', ');

export const calmScan = (share: number): string => `mix(vec3(1.0), ${vector(scan)} / max(sampledDiffuseColor.rgb, vec3(${number(darkest)})), ${number(share)})`;

export const cloudy = ([least, more]: readonly [number, number], cloud: string): string => `(${number(least)} + ${number(more)} * ${cloud})`;

export const streaked = ({ level, left }: Streaks, streak: string): string => `mix(${number(left)}, 1.0, smoothstep(${span(level)}, ${streak}))`;

export const gableWear = (at: string, seed: string, noise: string, cloud: string): string => `mix(1.0, ${number(gable.left)}, smoothstep(${span(gable.runs)}, ${noise}(${at} * ${vector(gable.run)} + ${seed} * vec2(91.0, 13.0))) * (1.0 - smoothstep(${span([scan[1] * 0.85, scan[1] * 1.15])}, ${cloud}))) * mix(1.0, ${number(gable.fresh)}, smoothstep(${span(gable.edge)}, ${noise}(${at} * ${vector(gable.patch)} + ${seed} * vec2(37.0, 71.0))))`;

export const CAST_VERTEX = {
  declare: 'varying vec4 vCast;',
  body: 'vCast = vec4(position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)), aStation.x);',
} as const;

export const castWear = (low: Joints, high: Joints): string => `float castAlong = vCast.w + vCast.z, castCloud = texture2D(map, vMapUv * ${number(cast.spread)}).g, castStreak = texture2D(map, vec2(castAlong + vCast.x, vMirage.y) * ${vector(cast.streak.repeat)}).g;
vec2 castRun = vMirage.y < ${number(cast.low)} ? ${vector([low.from, low.every])} : ${vector([high.from, high.every])}, castCell = vec2(castRun.y, ${number(cast.lifts.every)});
vec2 castGrid = vec2(castAlong - castRun.x, vMirage.y - ${number(cast.lifts.from)}) / castCell, castGap = (0.5 - abs(fract(castGrid) - 0.5)) * castCell, castSoft = max(vec2(fwidth(castAlong), fwidth(vMirage.y)), vec2(0.0005));
vec2 castLine = (1.0 - smoothstep(vec2(${number(cast.line)}), vec2(${number(cast.line)}) + castSoft, castGap)) * min(vec2(${number(cast.line * 2)}) / castSoft, vec2(1.0));
float castTone = fract(sin(dot(floor(castGrid), vec2(12.9898, 78.233))) * 43758.5453);
diffuseColor.rgb *= ${calmScan(cast.calm)} * ${cloudy(cast.cloud, 'castCloud')} * ${streaked(cast.streak, 'castStreak')} * (${number(cast.tone[0])} + ${number(cast.tone[1])} * castTone) * (1.0 - ${number(cast.dark)} * max(castLine.x, castLine.y));`;

export const CAST_LIT = `float castGlare = max(bakedNight.r, max(bakedNight.g, bakedNight.b)) * bakedShare * uTurn * (1.0 - smoothstep(${span(cast.glare.up)}, vMirage.y));
#if defined( RE_IndirectDiffuse )
  irradiance /= 1.0 + ${number(cast.glare.held)} * castGlare;
#endif`;
