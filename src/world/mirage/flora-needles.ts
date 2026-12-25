import { glslNumber, glslVector } from './glsl.ts';
import { WILD_NOISE } from './flora-wild.ts';

export const NEEDLES = {
  pixels: 2.1,
  least: 0.000001,
  edge: [0.48, 1.52],
  rim: { edge: [0.02, 1.34], from: 0.52, to: 0.96 },
  tone: [0.7, 1.3],
  bunch: { metres: 0.46, fine: [0.3, 0.85], slope: [0.7, -0.8], above: 0.24, top: 1.5, full: 0.9, shade: [0.5, 1.5], hole: [0.5, 1.4] },
  calm: [110, 300],
  sky: { from: -0.15, to: 0.85, share: 0.2, colour: [1.12, 1.12, 0.94] },
} as const;

const { pixels, least, edge, rim, tone, bunch, calm, sky } = NEEDLES;
const between = ([from, to]: readonly [number, number], share: string): string => `mix(${glslNumber(from)}, ${glslNumber(to)}, ${share})`;

export const needleMean = ([from, to]: readonly [number, number]): number => (from + to) / 2;

export const NEEDLE_GLSL = {
  pars: WILD_NOISE,
  held: 'float needleGrain = 0.5, needleBunch = 0.5;',
  cut: `float needleLevel = log2(max(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * ${glslNumber(pixels)}, ${glslNumber(least)})), needleWide = exp2(floor(needleLevel));
needleGrain = mix(wildHash(floor(vMapUv / needleWide)), wildHash(floor(vMapUv / (needleWide * 2.0)) + 19.0), fract(needleLevel));
float needleHeld = 1.0 - smoothstep(${glslNumber(calm[0])}, ${glslNumber(calm[1])}, length(vViewPosition)), needleRim = smoothstep(${glslNumber(rim.from)}, ${glslNumber(rim.to)}, 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)))) * needleHeld;
needleGrain = mix(0.5, needleGrain, needleHeld);
vec2 needleSpot = vMirage.xz + vMirage.y * ${glslVector(bunch.slope)};
float needleFine = 1.0 - smoothstep(${bunch.fine.map(glslNumber).join(', ')}, length(fwidth(vMirage)) / ${glslNumber(bunch.metres)}), needleFull = wildNoise(needleSpot / ${glslNumber(bunch.metres)});
needleBunch = mix(0.5, clamp(0.5 + (needleFull - wildNoise((needleSpot + ${glslVector(bunch.slope.map((way) => +(way * bunch.above).toFixed(4)))}) / ${glslNumber(bunch.metres)})) * ${glslNumber(bunch.top)} + (needleFull - 0.5) * ${glslNumber(bunch.full)}, 0.0, 1.0), needleFine);
diffuseColor.a *= mix(${between(edge, 'needleGrain')}, ${between(rim.edge, 'needleGrain')} * ${between(bunch.hole, 'needleBunch')}, needleRim);`,
  tone: `diffuseColor.rgb *= ${between(tone, 'needleGrain')} * ${between(bunch.shade, 'needleBunch')};
float needleUp = smoothstep(${glslNumber(sky.from)}, ${glslNumber(sky.to)}, inverseTransformDirection(normal, viewMatrix).y);
diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * ${glslVector(sky.colour)}, needleUp * ${glslNumber(sky.share)});`,
} as const;
