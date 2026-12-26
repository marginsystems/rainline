import * as THREE from 'three';
import { SOFT_CUT } from './finish.ts';
import type { SpeciesName } from './flora.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

type Pair = readonly [number, number];

export interface Softness {
  readonly share: number;
  readonly boughs: number;
  readonly lean: number;
  readonly hold: number;
}

export const SOFT = {
  luma: [0.2126, 0.7152, 0.0722],
  bough: { wave: [1.9, 2.5, 2.2], drift: [0.43, 0.37, 0.51], bend: 0.9, stir: [40, 27, 33], reach: 0.45, tone: [0.62, 1.12], gone: [260, 700] },
  card: { own: [0.4, 0.12], at: [12, 70], relief: 0.5, wrap: 0.24 },
  flat: { share: [0.28, 0.8], at: [14, 60], gain: 1.15 },
  inner: [0.62, 0.46],
  under: [0.58, 0.55, 0.47],
  lump: 0.5,
  speckle: { share: [0.55, 0.28], at: [14, 80] },
  through: { colour: [0.76, 1, 1.08], gain: 1.38, share: 0.4, fall: 1.25, against: 0.18, rim: 4, open: [0.2, 0.9], least: 0.35 },
  cover: { at: [16, 80], below: [0.11, 0.4], above: [0.1, 0.09], least: 0.2 },
  species: {
    umbrella: { share: 1, boughs: 1, lean: 0.75, hold: 0.76 },
    olive: { share: 0.7, boughs: 1.6, lean: 0.6, hold: 0.87 },
    cypress: { share: 0.85, boughs: 1.5, lean: 0.35, hold: 0.78 },
    scrub: { share: 0.85, boughs: 2.4, lean: 0.4, hold: 0.87 },
    lucida: { share: 0.85, boughs: 2.4, lean: 0.4, hold: 0.87 },
    burchell: { share: 0.85, boughs: 2.4, lean: 0.4, hold: 0.87 },
    didelta: { share: 0.85, boughs: 2.4, lean: 0.4, hold: 0.87 },
  },
} as const;

const { bough, card, flat, inner, under, lump, speckle, through, cover } = SOFT, KNOWN: Partial<Readonly<Record<SpeciesName, Softness>>> = SOFT.species, HARD: Softness = { share: 0, boughs: 1, lean: 0, hold: 1 };

export const softOf = (name: SpeciesName): THREE.IUniform<THREE.Vector4> => {
  const { share, boughs, lean, hold } = KNOWN[name] ?? HARD;
  return { value: new THREE.Vector4(share, boughs, lean, hold) };
};

const step = ([from, to]: Pair, value: string): string => `smoothstep(${n(from)}, ${n(to)}, ${value})`;
const fading = ({ share, at }: { readonly share: Pair; readonly at: Pair }): string => `mix(${share.map(n).join(', ')}, ${step(at, 'softAway')})`;

export const softEdge = (alpha: number, below: number, above: number): number => Math.min(1, Math.max(0, (alpha - 0.5 + below) / (below + above)));

export const SOFT_GLSL = {
  pars: 'uniform vec4 uSoft;',
  held: `float softOn = uSoft.x * (1.0 - uTurn), softAway = length(vViewPosition), softHigh = 0.0;
vec3 softSlope = vec3(0.0);
if (softOn > 0.0) {
  vec3 softTurn = vCoat.w * ${v(bough.stir)}, softAt = vMirage * ${v(bough.wave)} * uSoft.y;
  softAt += ${n(bough.bend)} * sin(softAt.zxy * ${v(bough.drift)} + softTurn.yzx) + softTurn;
  vec3 softSin = sin(softAt), softCos = cos(softAt);
  float softSeen = 1.0 - ${step(bough.gone, 'softAway')};
  softHigh = softSin.x * softSin.y * softSin.z * softSeen;
  softSlope = softCos * softSin.yzx * softSin.zxy * softSeen;
}`,
  flat: `diffuseColor.rgb = mix(diffuseColor.rgb, needleSoft.rgb * ${n(flat.gain)}, softOn * ${fading(flat)});`,
  cover: `if (softOn > 0.0) {
  float softPixel = clamp(fwidth(diffuseColor.a) * 0.5, ${n(SOFT_CUT.least)}, ${n(SOFT_CUT.most)}), softFar = ${step(cover.at, 'softAway')};
  float softBelow = max(mix(${cover.below.map(n).join(', ')}, softFar) * softOn, softPixel), softAbove = max(mix(${cover.above.map(n).join(', ')}, softFar) * softOn, softPixel);
  float softCover = clamp((diffuseColor.a - alphaTest + softBelow) / (softBelow + softAbove), 0.0, 1.0);
  if (softCover <= ${n(cover.least)}) discard;
  diffuseColor.a = alphaTest + (softCover * 2.0 - 1.0) * ${n(SOFT_CUT.least)};
}`,
  card: `mix(${card.own.map(n).join(', ')}, ${step(card.at, 'softAway')})`,
  relief: `(1.0 - ${n(1 - card.relief)} * softOn)`,
  bent: `leafLean += directionalLights[0].direction * ${n(card.wrap)} * softOn - (viewMatrix * vec4(softSlope, 0.0)).xyz * uSoft.z * softOn;`,
  inner: `${n(inner[0])} + ${n(inner[1])} * leafSent.y`,
  under: v(under),
  lump: `(1.0 - ${n(1 - lump)} * softOn)`,
  tone: `diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, ${v(SOFT.luma)})), diffuseColor.rgb, mix(1.0, uSoft.w, softOn));
diffuseColor.rgb *= mix(1.0, mix(${bough.tone.map(n).join(', ')}, ${step([-bough.reach, bough.reach], '-softHigh')}), softOn);
leafSpeck = mix(leafSpeck, 1.0 + (leafSpeck - 1.0) * ${fading(speckle)}, softOn);`,
  through: `float leafScatter = (${n(through.share)} * exp(${n(through.fall)} * (leafFaced - 1.0)) + ${n(through.against)} * leafAgainst * leafAgainst * (1.0 + ${n(through.rim)} * leafRim) * leafSent.z) * mix(${n(through.least)}, 1.0, ${step(through.open, 'leafSent.y')});
  totalEmissiveRadiance += diffuseColor.rgb * ${v(through.colour.map((part) => +(part * through.gain).toFixed(3)))} * directionalLights[0].color * leafCloud * leafScatter * uPlantGlow * softOn;`,
} as const;
