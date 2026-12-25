import { glslNumber, glslVector } from './glsl.ts';
import { WILD_NOISE } from './flora-wild.ts';

export const NEEDLES = {
  pixels: 2.1,
  least: 0.000001,
  edge: [0.48, 1.52],
  tone: [0.7, 1.3],
  calm: [110, 300],
  sky: { from: -0.15, to: 0.85, share: 0.2, colour: [1.12, 1.12, 0.94] },
} as const;

const { pixels, least, edge, tone, calm, sky } = NEEDLES;
const between = ([from, to]: readonly [number, number], share: string): string => `mix(${glslNumber(from)}, ${glslNumber(to)}, ${share})`;

export const needleMean = ([from, to]: readonly [number, number]): number => (from + to) / 2;

export const NEEDLE_GLSL = {
  pars: WILD_NOISE,
  held: 'float needleGrain = 0.5;',
  cut: `float needleLevel = log2(max(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * ${glslNumber(pixels)}, ${glslNumber(least)})), needleWide = exp2(floor(needleLevel));
needleGrain = mix(wildHash(floor(vMapUv / needleWide)), wildHash(floor(vMapUv / (needleWide * 2.0)) + 19.0), fract(needleLevel));
needleGrain = mix(0.5, needleGrain, 1.0 - smoothstep(${glslNumber(calm[0])}, ${glslNumber(calm[1])}, length(vViewPosition)));
diffuseColor.a *= ${between(edge, 'needleGrain')};`,
  tone: `diffuseColor.rgb *= ${between(tone, 'needleGrain')};
float needleUp = smoothstep(${glslNumber(sky.from)}, ${glslNumber(sky.to)}, inverseTransformDirection(normal, viewMatrix).y);
diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * ${glslVector(sky.colour)}, needleUp * ${glslNumber(sky.share)});`,
} as const;
