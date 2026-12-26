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
  rag: { hole: [0.4, 0.72], mean: 0.2, rimAt: [0.35, 0.95], need: [0.1, 0.95], under: { at: [-0.7, 0.05], need: 0.45 }, far: 0.35 },
  crisp: { gain: 2.6, to: [0.32, 1.9], dark: 0.001, even: { umbrella: [1.211, 0.0675], olive: [1.015, 0] } },
  tone: [0.45, 1.55],
  bunch: { metres: 0.32, fine: [0.3, 0.85], slope: [0.7, -0.8], above: 0.17, top: 1.5, full: 0.9, shade: [0.5, 1.5] },
  most: 1.7,
  night: 1.3,
  calm: [110, 300],
  sky: { from: -0.15, to: 0.85, share: 0.14, colour: [1.12, 1.12, 0.94] },
} as const;

export const TUFTS = {
  fine: [0.3, 0.85],
  above: 0.53,
  grain: [0.6, 1.4],
  species: { cypress: [0.34, 0.35], scrub: [0.2, 1], lucida: [0.2, 0.9], burchell: [0.2, 0.9], didelta: [0.2, 0.9] },
} as const;

const TUFTED: Partial<Record<SpeciesName, Pair>> = TUFTS.species, SMOOTH: Pair = [1, 0];
export const tuftOf = (name: SpeciesName): THREE.IUniform<THREE.Vector2> => ({ value: new THREE.Vector2(...(TUFTED[name] ?? SMOOTH)) });

const { pixels, least, luma, fray, rag, airy, crisp, tone, bunch, most, night, calm, sky } = NEEDLES, LUMA = glslVector(luma);
const between = ([from, to]: Pair, share: string): string => `mix(${glslNumber(from)}, ${glslNumber(to)}, ${share})`;

const EVEN: Partial<Record<SpeciesName, Pair>> = crisp.even, UNTOUCHED: Pair = [1, 0];

export const needleEven = (name: SpeciesName): THREE.IUniform<THREE.Vector2> => ({ value: new THREE.Vector2(...(EVEN[name] ?? UNTOUCHED)) });
export const needleMean = ([from, to]: Pair): number => (from + to) / 2;

const step = ([from, to]: Pair, value: string): string => `smoothstep(${glslNumber(from)}, ${glslNumber(to)}, ${value})`;

export const raggedEdge = (full: string, fine: string, share = '1.0'): string => `vec3 ragOut = normalize(vNormal);
float ragNeed = ${share} * (${between(rag.need, step(rag.rimAt, '1.0 - abs(dot(ragOut, normalize(vViewPosition)))'))} + ${glslNumber(rag.under.need)} * (1.0 - ${step(rag.under.at, 'dot(ragOut, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)')}));
diffuseColor.a *= max(1.0 - ragNeed * mix(${glslNumber(rag.mean)}, ${step(rag.hole, `1.0 - ${full}`)}, ${fine}), 0.0);`;

export const NEEDLE_GLSL = {
  pars: `${WILD_NOISE}\nuniform vec2 uNeedleEven;`,
  held: 'float needleGrain = 0.5, needleBunch = 0.5, needleCrisp = 1.0, needleBare = diffuseColor.a, leafSpeck = 1.0;',
  cut: `float needleLevel = log2(max(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * ${glslNumber(pixels)}, ${glslNumber(least)})), needleWide = exp2(floor(needleLevel)), needleHeld = 1.0 - smoothstep(${glslNumber(calm[0])}, ${glslNumber(calm[1])}, length(vViewPosition));
vec4 needleSoft = texture2D(map, vMapUv, ${glslNumber(fray.blur)});
needleGrain = mix(0.5, mix(wildHash(floor(vMapUv / needleWide)), wildHash(floor(vMapUv / (needleWide * 2.0)) + 19.0), fract(needleLevel)), needleHeld);
needleCrisp = clamp(1.0 + (dot(diffuseColor.rgb, ${LUMA}) / max(dot(needleSoft.rgb, ${LUMA}), ${glslNumber(crisp.dark)}) - uNeedleEven.x + uNeedleEven.y * log2(max(max(cutTexels.x, cutTexels.y), 1.0))) * ${glslNumber(crisp.gain)} * needleHeld, ${crisp.to.map(glslNumber).join(', ')});
vec2 needleSpot = vMirage.xz + vMirage.y * ${glslVector(bunch.slope)};
float needleFine = 1.0 - smoothstep(${bunch.fine.map(glslNumber).join(', ')}, length(fwidth(vMirage)) / ${glslNumber(bunch.metres)}), needleFull = wildNoise(needleSpot / ${glslNumber(bunch.metres)});
needleBunch = mix(0.5, clamp(0.5 + (needleFull - wildNoise((needleSpot + ${glslVector(bunch.slope.map((way) => +(way * bunch.above).toFixed(4)))}) / ${glslNumber(bunch.metres)})) * ${glslNumber(bunch.top)} + (needleFull - 0.5) * ${glslNumber(bunch.full)}, 0.0, 1.0), needleFine);
diffuseColor.a = mix(needleBare, needleSoft.a, ${glslNumber(fray.soft)}) * ${glslNumber(LEAF_CUT * LEAF_CUT)} / (mix(cutting.x, cutting.y, cutBlur) * mix(1.0, ${between(airy, 'vCoat.w')}, needleHeld) * ${between(fray.cut, `mix(needleGrain, 1.0 - needleBunch, ${glslNumber(fray.bunch)})`)});
${raggedEdge('needleFull', 'needleFine', between([rag.far, 1], 'needleHeld'))}`,
  tone: `leafSpeck = min(needleCrisp * ${between(tone, 'needleGrain')} * ${between(bunch.shade, 'needleBunch')}, ${glslNumber(most)});
diffuseColor.rgb *= mix(1.0, min(leafSpeck, ${glslNumber(night)}), uTurn);
float needleUp = smoothstep(${glslNumber(sky.from)}, ${glslNumber(sky.to)}, inverseTransformDirection(normal, viewMatrix).y);
diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, ${LUMA}) * ${glslVector(sky.colour)}, needleUp * ${glslNumber(sky.share)});`,
} as const;

const TUFT_BUNCH = `clamp(0.5 + (tuftFull - wildNoise(tuftSpot + ${glslVector(bunch.slope.map((way) => +(way * TUFTS.above).toFixed(4)))})) * ${glslNumber(bunch.top)} + (tuftFull - 0.5) * ${glslNumber(bunch.full)}, 0.0, 1.0)`;

export const TUFT_GLSL = {
  pars: `${WILD_NOISE}\nuniform vec2 uTuft;`,
  cut: `if (uTuft.y > 0.0) {
  float tuftLevel = log2(max(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * ${glslNumber(pixels)}, ${glslNumber(least)})), tuftWide = exp2(floor(tuftLevel)), tuftHeld = 1.0 - smoothstep(${glslNumber(calm[0])}, ${glslNumber(calm[1])}, length(vViewPosition));
  vec2 tuftSpot = (vMirage.xz + vMirage.y * ${glslVector(bunch.slope)}) / uTuft.x;
  float tuftFine = 1.0 - ${step(TUFTS.fine, 'length(fwidth(vMirage)) / uTuft.x')}, tuftFull = wildNoise(tuftSpot);
  needleGrain = mix(0.5, mix(wildHash(floor(vMapUv / tuftWide)), wildHash(floor(vMapUv / (tuftWide * 2.0)) + 19.0), fract(tuftLevel)), tuftHeld);
  needleBunch = mix(0.5, ${TUFT_BUNCH}, tuftFine);
  ${raggedEdge('tuftFull', 'tuftFine', `uTuft.y * ${between([rag.far, 1], 'tuftHeld')}`)}
}`,
  tone: `leafSpeck = min(mix(1.0, ${between(TUFTS.grain, 'needleGrain')} * ${between(bunch.shade, 'needleBunch')}, uTuft.y), ${glslNumber(most)});
diffuseColor.rgb *= mix(1.0, min(leafSpeck, ${glslNumber(night)}), uTurn);`,
} as const;
