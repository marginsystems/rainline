import * as THREE from 'three';
import { LEAF_CUT } from './flora-levels.ts';
import type { SpeciesName } from './flora.ts';
import { glslNumber, glslVector } from './glsl.ts';
import { WILD_NOISE } from './flora-wild.ts';

type Pair = readonly [number, number];

export const NEEDLES = {
  pixels: 2.6,
  least: 0.000001,
  luma: [0.2126, 0.7152, 0.0722],
  fray: { blur: 2.2, soft: 0.6, cut: [0.12, 0.86], bunch: 0.25 },
  airy: [0.92, 1.26],
  crisp: { gain: 1.8, to: [0.4, 1.8], dark: 0.001, even: { umbrella: [1.211, 0.0675], olive: [1.015, 0] } },
  tone: [0.7, 1.3],
  bunch: { metres: 0.46, fine: [0.3, 0.85], slope: [0.7, -0.8], above: 0.24, top: 1.5, full: 0.9, shade: [0.5, 1.5] },
  calm: [110, 300],
  sky: { from: -0.15, to: 0.85, share: 0.14, colour: [1.12, 1.12, 0.94] },
} as const;

const { pixels, least, luma, fray, airy, crisp, tone, bunch, calm, sky } = NEEDLES, LUMA = glslVector(luma);
const between = ([from, to]: Pair, share: string): string => `mix(${glslNumber(from)}, ${glslNumber(to)}, ${share})`;

const EVEN: Partial<Record<SpeciesName, Pair>> = crisp.even, UNTOUCHED: Pair = [1, 0];

export const needleEven = (name: SpeciesName): THREE.IUniform<THREE.Vector2> => ({ value: new THREE.Vector2(...(EVEN[name] ?? UNTOUCHED)) });
export const needleMean = ([from, to]: Pair): number => (from + to) / 2;

export const NEEDLE_GLSL = {
  pars: `${WILD_NOISE}\nuniform vec2 uNeedleEven;`,
  held: 'float needleGrain = 0.5, needleBunch = 0.5, needleCrisp = 1.0, needleBare = diffuseColor.a;',
  cut: `float needleLevel = log2(max(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * ${glslNumber(pixels)}, ${glslNumber(least)})), needleWide = exp2(floor(needleLevel)), needleHeld = 1.0 - smoothstep(${glslNumber(calm[0])}, ${glslNumber(calm[1])}, length(vViewPosition));
vec4 needleSoft = texture2D(map, vMapUv, ${glslNumber(fray.blur)});
needleGrain = mix(0.5, mix(wildHash(floor(vMapUv / needleWide)), wildHash(floor(vMapUv / (needleWide * 2.0)) + 19.0), fract(needleLevel)), needleHeld);
needleCrisp = clamp(1.0 + (dot(diffuseColor.rgb, ${LUMA}) / max(dot(needleSoft.rgb, ${LUMA}), ${glslNumber(crisp.dark)}) - uNeedleEven.x + uNeedleEven.y * log2(max(max(cutTexels.x, cutTexels.y), 1.0))) * ${glslNumber(crisp.gain)} * needleHeld, ${crisp.to.map(glslNumber).join(', ')});
vec2 needleSpot = vMirage.xz + vMirage.y * ${glslVector(bunch.slope)};
float needleFine = 1.0 - smoothstep(${bunch.fine.map(glslNumber).join(', ')}, length(fwidth(vMirage)) / ${glslNumber(bunch.metres)}), needleFull = wildNoise(needleSpot / ${glslNumber(bunch.metres)});
needleBunch = mix(0.5, clamp(0.5 + (needleFull - wildNoise((needleSpot + ${glslVector(bunch.slope.map((way) => +(way * bunch.above).toFixed(4)))}) / ${glslNumber(bunch.metres)})) * ${glslNumber(bunch.top)} + (needleFull - 0.5) * ${glslNumber(bunch.full)}, 0.0, 1.0), needleFine);
diffuseColor.a = mix(needleBare, needleSoft.a, ${glslNumber(fray.soft)}) * ${glslNumber(LEAF_CUT * LEAF_CUT)} / (mix(cutting.x, cutting.y, cutBlur) * mix(1.0, ${between(airy, 'vCoat.w')}, needleHeld) * ${between(fray.cut, `mix(needleGrain, 1.0 - needleBunch, ${glslNumber(fray.bunch)})`)});`,
  tone: `diffuseColor.rgb *= needleCrisp * ${between(tone, 'needleGrain')} * ${between(bunch.shade, 'needleBunch')};
float needleUp = smoothstep(${glslNumber(sky.from)}, ${glslNumber(sky.to)}, inverseTransformDirection(normal, viewMatrix).y);
diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, ${LUMA}) * ${glslVector(sky.colour)}, needleUp * ${glslNumber(sky.share)});`,
} as const;
