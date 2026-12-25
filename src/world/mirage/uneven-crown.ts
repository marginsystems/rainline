import * as THREE from 'three';
import type { SpeciesName } from './flora.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export interface Uneven {
  readonly stretch: number;
  readonly lean: number;
  readonly bump: number;
  readonly ripple: number;
  readonly tall: number;
  readonly dome: number;
}

export const UNEVEN = {
  lots: [7.13, 13.7, 29.3, 53.9],
  turn: 6.283185,
  least: -0.72,
  waves: { along: 0.78, across: 0.97, up: 1.7 },
  crownFrom: [0.45, 0.72],
  tilt: 0.16,
  wide: 4.8,
  species: {
    umbrella: { stretch: 0.3, lean: 1.1, bump: 0.42, ripple: 0.08, tall: 12.4, dome: 1.1 },
    olive: { stretch: 0.26, lean: 0.45, bump: 0.3, ripple: 0.1, tall: 4.7, dome: 0 },
    cypress: { stretch: 0.14, lean: 0.35, bump: 0, ripple: 0.16, tall: 9.1, dome: 0 },
  },
} as const satisfies { readonly species: Partial<Readonly<Record<SpeciesName, Uneven>>> } & Record<string, unknown>;

const PLAIN: Uneven = { stretch: 0, lean: 0, bump: 0, ripple: 0, tall: 1, dome: 0 }, known: Partial<Readonly<Record<SpeciesName, Uneven>>> = UNEVEN.species;

export const unevenOf = (name: SpeciesName): Uneven => known[name] ?? PLAIN;

export const unevenUniforms = (name: SpeciesName): Readonly<Record<string, THREE.IUniform>> => {
  const { stretch, lean, bump, ripple, tall, dome } = unevenOf(name);
  return { uUneven: { value: new THREE.Vector4(stretch, lean, bump, ripple) }, uUnevenTall: { value: new THREE.Vector2(tall, dome) } };
};

const { waves, crownFrom } = UNEVEN;

export const UNEVEN_GLSL = {
  declare: 'uniform vec4 uUneven; uniform vec2 uUnevenTall;',
  body: (lot: string): string => `if (uUneven.x > 0.0) {
  vec4 treeLot = fract(${lot} * ${v(UNEVEN.lots)}), treeTurn = treeLot * ${n(UNEVEN.turn)};
  float treeUp = max(transformed.y, 0.0) / uUnevenTall.x, treeCrown = smoothstep(${n(crownFrom[0])}, ${n(crownFrom[1])}, treeUp);
  vec2 treeWay = vec2(cos(treeTurn.x), sin(treeTurn.x)), treeSide = vec2(-treeWay.y, treeWay.x);
  float treeAlong = dot(transformed.xz, treeWay), treeAcross = dot(transformed.xz, treeSide);
  transformed.y += treeCrown * uUnevenTall.y * max(1.0 - dot(transformed.xz, transformed.xz) / ${n(UNEVEN.wide ** 2)}, 0.0);
  transformed.xz += treeWay * treeAlong * uUneven.x * mix(${n(UNEVEN.least)}, 1.0, treeLot.y) + transformed.xz * uUneven.w * sin(transformed.y * ${n(waves.up)} + treeTurn.w);
  transformed.y += treeCrown * uUneven.z * (sin(treeAlong * ${n(waves.along)} + treeTurn.z) * cos(treeAcross * ${n(waves.across)} + treeTurn.w) + treeAlong * ${n(UNEVEN.tilt)} * (treeLot.w - 0.5));
  transformed.xz += vec2(cos(treeTurn.z), sin(treeTurn.z)) * treeUp * treeUp * uUneven.y * treeLot.y;
}`,
} as const;
