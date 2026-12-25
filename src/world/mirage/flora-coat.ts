import * as THREE from 'three';
import type { SpeciesName } from './flora.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

type Pair = readonly [number, number];

export interface CoatOf {
  readonly keep: number;
  readonly kinds: number;
  readonly foot: Pair;
}

export const COAT = {
  luma: [0.2126, 0.7152, 0.0722],
  lots: [5.17, 9.73, 23.1],
  kinds: { olive: [1.05, 1, 0.95], sage: [0.99, 1, 1.05], khaki: [1.1, 1, 0.82], brown: [1.28, 0.96, 0.8], sagesFrom: [0.46, 0.54], driesFrom: [0.7, 0.76], brownsFrom: [0.93, 0.97] },
  bloom: { from: 0.5, to: 0.75, pink: [1, 0.2, 0.28], coral: [1, 0.33, 0.12], blush: [1.02, 0.52, 0.49], pinksFrom: [0.43, 0.47], coralsFrom: [0.7, 0.74], blushesFrom: [0.86, 0.9] },
  plant: [0.74, 1.18],
  inner: { base: 0.2, gain: 1.02, near: [22, 76] },
  lump: { waves: [7.3, 8.9, 6.7], stir: [40, 27, 33], from: 0.04, to: 0.4, dark: 0.55 },
  foot: [0.46, 0.4, 0.34],
  through: { colour: [0.92, 1.12, 0.55], from: 0.42, to: 0.95, gain: 1.7 },
  species: {
    umbrella: { keep: 0.48, kinds: 0.3, foot: [-2, -1] },
    cypress: { keep: 0.5, kinds: 0.4, foot: [0, 1.6] },
    olive: { keep: 0.52, kinds: 0.45, foot: [1.1, 2.3] },
    vine: { keep: 0.72, kinds: 0.25, foot: [0.42, 1.05] },
    bougain: { keep: 0.74, kinds: 0.1, foot: [-0.6, 0.3] },
    agave: { keep: 0.56, kinds: 0.35, foot: [0, 0.35] },
    grass: { keep: 0.62, kinds: 0.6, foot: [0, 0.3] },
    scrub: { keep: 0.54, kinds: 1, foot: [0, 0.95] },
    lucida: { keep: 0.5, kinds: 1, foot: [0.1, 1.2] },
    burchell: { keep: 0.52, kinds: 1, foot: [0, 0.95] },
    rooibos: { keep: 0.6, kinds: 0.45, foot: [0, 0.45] },
    didelta: { keep: 0.46, kinds: 1, foot: [0, 0.5] },
    straw: { keep: 0.62, kinds: 0.3, foot: [0, 0.3] },
  },
} as const satisfies { readonly species: Readonly<Record<SpeciesName, CoatOf>> } & Record<string, unknown>;

const { bloom, kinds, inner, lump, through } = COAT, step = ([from, to]: Pair, value: string): string => `smoothstep(${n(from)}, ${n(to)}, ${value})`;

export const COAT_GLSL = {
  vertexPars: 'varying vec4 vCoat;',
  vertex: `vCoat = vec4(position.y, fract(aGrow * ${v(COAT.lots)}));`,
  pars: 'varying vec4 vCoat; uniform vec4 uCoat;',
  body: `vec3 coatLot = vCoat.yzw;
float coatNear = 1.0 - ${step(inner.near, 'length(vViewPosition)')};
vec3 coatKind = mix(mix(${v(kinds.olive)}, ${v(kinds.sage)}, ${step(kinds.sagesFrom, 'coatLot.x')}), mix(${v(kinds.khaki)}, ${v(kinds.brown)}, ${step(kinds.brownsFrom, 'coatLot.x')}), ${step(kinds.driesFrom, 'coatLot.x')});
float coatBloom = ${step([bloom.from, bloom.to], '1.0 - max(diffuseColor.g, diffuseColor.b) / max(diffuseColor.r, 0.001)')} * ${step(bloom.pinksFrom, 'coatLot.x')};
vec3 coatHue = mix(mix(${v(bloom.pink)}, ${v(bloom.coral)}, ${step(bloom.coralsFrom, 'coatLot.x')}), ${v(bloom.blush)}, ${step(bloom.blushesFrom, 'coatLot.x')});
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.r * coatHue, coatBloom);
diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, ${v(COAT.luma)})), diffuseColor.rgb, uCoat.x) * mix(vec3(1.0), coatKind, uCoat.y) * mix(${n(COAT.plant[0])}, ${n(COAT.plant[1])}, coatLot.y);
float coatLump = ${(['x', 'y', 'z'] as const).map((axis, i) => `sin(vMirage.${axis} * ${n(lump.waves[i] ?? 1)} + coatLot.z * ${n(lump.stir[i] ?? 1)})`).join(' * ')};
diffuseColor.rgb *= mix(1.0, (${n(inner.base)} + ${n(inner.gain)} * leafSent.y) / (0.4 + 0.6 * leafSent.y), coatNear) * (1.0 - ${n(lump.dark)} * ${step([lump.from, lump.to], 'coatLump')} * coatNear);
diffuseColor.rgb *= mix(${v(COAT.foot)}, vec3(1.0), smoothstep(uCoat.z, uCoat.w, vCoat.x));`,
  through: `diffuseColor.rgb * ${v(through.colour.map((part) => +(part * through.gain).toFixed(3)))} * ${step([through.from, through.to], 'leafSent.y')}`,
} as const;

export const coatOf = (name: SpeciesName): THREE.IUniform<THREE.Vector4> => {
  const { keep, kinds: share, foot } = COAT.species[name];
  return { value: new THREE.Vector4(keep, share, ...foot) };
};
