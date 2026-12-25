import * as THREE from 'three';
import type { HandUniforms } from './driver.ts';
import { glsl, pair, vector } from './glsl.ts';
import type { CabinLight, Dress, Extra } from './light.ts';
import type { CabinPictures } from './pictures.ts';
import { GLOVE_DECLARE, GLOVE_HIDE, GLOVE_RELIEF, GLOVE_SURFACE, GLOVE_VERTEX, WEAR, WEAR_DECLARE, WEAR_SHINE, WEAR_SURFACE, wearVertex } from './wear.ts';

export const TRIM = {
  cells: 8,
  widest: 32 / 2176,
  soft: 2.6,
  even: [[0, 1], [0.6, 0.4], [0.6, 0.3], [0.6, 0.35], [0.385, 0.42], [0.71, 0.5], [0, 1], [0, 1]],
  cloth: 1.08,
  loose: 1.6,
  rough: [0.07, 1],
  kinds: { nap: 1, lamp: 2, needle: 3, paint: 4, sleeve: 5 },
  pile: [0.56, 0.49, 0.44],
  stitches: 6,
  grain: 0.5,
  leather: { cell: 1, colour: [0.138, 0.09, 0.058], chroma: [0.5, 0.8] },
  metal: 0.5,
  vinyl: 0.55,
  enamel: { fade: [0.52, 0.8, 0.9], chroma: [0.7, 0.92] },
  close: 0.36,
  lamps: { colours: [[1, 0.5, 0.1], [1, 0.4, 0.06], [1, 0.17, 0.03], [1, 0.05, 0.02]], off: 0.004, cap: 0.35 },
  lifted: { factor: -1, units: -4 },
  code: 255,
} as const;

export interface SheetMarks {
  readonly cells: readonly THREE.Vector4[];
  readonly bump: number;
}

export interface LampUniforms {
  readonly uLamps: THREE.IUniform<THREE.Vector4>;
  readonly uGlow: THREE.IUniform<THREE.Vector2>;
}

export interface Coats {
  readonly trim: THREE.MeshStandardMaterial;
  readonly stitch: THREE.MeshStandardMaterial;
  readonly right: THREE.MeshStandardMaterial;
  readonly left: THREE.MeshStandardMaterial;
}

const isCell = (value: unknown): value is readonly [number, number, number, number] => Array.isArray(value) && value.length === 4 && value.every((part) => typeof part === 'number');

export function sheetMarks({ name, userData }: Pick<THREE.Material, 'name' | 'userData'>): SheetMarks {
  const cells: unknown = userData['cells'], bump: unknown = userData['bump'];
  if (!Array.isArray(cells) || cells.length !== TRIM.cells || !cells.every(isCell) || typeof bump !== 'number') throw new Error(`${name} does not say where its pictures are`);
  return { cells: cells.map((cell) => new THREE.Vector4(...cell)), bump };
}

export const LOOK_DECLARE = `
attribute vec4 _tint;
attribute vec4 _look;
varying vec3 vTone;
varying vec4 vFinish;`;

const code = (channel: string): string => `int(_look.${channel} * ${glsl(TRIM.code)} + 0.5)`;

export const isKind = (kind: keyof typeof TRIM.kinds): string => `${code('a')} == ${TRIM.kinds[kind]}`;

const { lamps, leather, enamel } = TRIM, wear = wearVertex({ nap: isKind('nap'), sleeve: isKind('sleeve'), leather: `${code('b')} == ${leather.cell}`, stitch: `${code('b')} >= ${TRIM.stitches}`, metal: `_look.g > ${glsl(TRIM.metal)}`, vinyl: `${code('b')} == 0 && ${code('a')} == 0 && _look.r > ${glsl(TRIM.vinyl)}` });

const vertex = (bump: number): Extra & { readonly shape: string } => ({
  declare: `${LOOK_DECLARE}
uniform vec4 uCells[ ${TRIM.cells} ];
uniform vec4 uLamps;
uniform vec2 uGlow;
varying vec4 vCell;
varying vec2 vEven;
varying vec3 vGlow;${wear.declare}`,
  shape: wear.shape,
  place: `
vTone = _tint.rgb * _tint.rgb;
vFinish = vec4(_look.rg, _tint.a * ${glsl(bump)}, ${isKind('nap')} ? 1.0 : ${isKind('sleeve')} ? ${glsl(TRIM.cloth)} : 0.0);
vFinish.z *= 1.0 + ${glsl(TRIM.grain - 1)} * vFinish.w;
if (${isKind('nap')}) vTone *= ${vector(TRIM.pile)};
if (${isKind('sleeve')}) {
  vTone = ${vector(WEAR.sleeve.wool)};
  vFinish.z *= ${glsl(WEAR.sleeve.crumple)};
}
vCell = uCells[ ${code('b')} ];
vEven = ${TRIM.even.map((shade, i) => `${code('b')} == ${i} ? ${vector(shade)} : `).join('')}${vector(TRIM.even[0])};
if (${code('b')} == ${leather.cell}) vTone = mix(vTone, ${vector(leather.colour)}, smoothstep(${pair(leather.chroma)}, (vTone.r - vTone.b) / max(vTone.r, 0.001)));
if (${code('b')} == 0 && ${code('a')} == 0) vTone *= mix(vec3(1.0), ${vector(enamel.fade)}, smoothstep(${pair(enamel.chroma)}, (vTone.r - vTone.b) / max(vTone.r, 0.001)));
vGlow = vec3(0.0);
if (${isKind('lamp')}) {
  float place = floor(clamp(uv.x, 0.0, 0.9999) * 8.0), inward = min(place, 7.0 - place);
  vec4 pick = vec4(equal(vec4(inward), vec4(0.0, 1.0, 2.0, 3.0)));
  vec3 tint = ${lamps.colours.map((colour, i) => `${vector(colour)} * pick[ ${i} ]`).join(' + ')};
  float lit = dot(uLamps, pick);
  vTone = mix(vTone, tint * ${glsl(lamps.cap)}, 0.5 + 0.5 * lit);
  vGlow = tint * mix(${glsl(lamps.off)}, uGlow.x, lit);
}
if (${isKind('needle')}) vGlow = vTone * uGlow.y;
if (${isKind('sleeve')} && gl_Position.w < ${glsl(TRIM.close)}) gl_Position.z = gl_Position.w * mix(-1.0, projectionMatrix[ 3 ][ 2 ] / ${glsl(TRIM.close)} - projectionMatrix[ 2 ][ 2 ], gl_Position.w / ${glsl(TRIM.close)});`,
});

const DECLARE = `
uniform sampler2D uSheet;
uniform float uSolid;
varying vec3 vTone;
varying vec4 vFinish;
varying vec4 vCell;
varying vec2 vEven;
varying vec3 vGlow;${WEAR_DECLARE}`;

const SWAPS = {
  '#include <color_fragment>': `
vec2 sheetAcross = dFdx(vNormalMapUv) * vCell.zw * ${glsl(TRIM.soft)}, sheetDown = dFdy(vNormalMapUv) * vCell.zw * ${glsl(TRIM.soft)};
float sheetNear = min(${glsl(TRIM.widest)} / sqrt(max(max(dot(sheetAcross, sheetAcross), dot(sheetDown, sheetDown)), 0.0000000001)), 1.0);
vec3 sheet = vec3(1.0), relief = vec3(0.0, 0.0, 1.0);
if (vCell.z > 0.0) {
  vec2 spot = vCell.xy + fract(vNormalMapUv) * vCell.zw;
  sheet = textureGrad(uSheet, spot, sheetAcross * sheetNear, sheetDown * sheetNear).rgb;
  relief = textureGrad(normalMap, spot, sheetAcross * sheetNear, sheetDown * sheetNear).xyz * 2.0 - 1.0;
}
float bump = vFinish.z * sheetNear, loose = max(1.0 - length(relief), 0.0) * bump * bump;
relief.xy *= vec2(bump, -bump);
diffuseColor = vec4(vTone * mix(vEven.x, sheet.r * sheet.r, vEven.y), diffuseColor.a * sheet.b);`,
  '#include <roughnessmap_fragment>': `
float roughnessFactor = vFinish.x * sheet.g;
roughnessFactor *= roughnessFactor;
roughnessFactor = clamp(sqrt(sqrt(roughnessFactor * roughnessFactor + ${glsl(TRIM.loose)} * loose)), ${glsl(TRIM.rough[0])}, ${glsl(TRIM.rough[1])});`,
  '#include <metalnessmap_fragment>': 'float metalnessFactor = vFinish.y;',
  '#include <normal_fragment_maps>': `normal = normalize(tbn * relief);${WEAR_SURFACE}`,
  '#include <lights_fragment_end>': `#include <lights_fragment_end>${WEAR_SHINE}`,
} as const;

const GLOVE_SWAPS = { '#include <map_fragment>': GLOVE_HIDE, '#include <normal_fragment_maps>': GLOVE_RELIEF } as const;

export function trimDress({ cells, bump }: SheetMarks, sheet: THREE.Texture, { uLamps, uGlow }: LampUniforms): Dress {
  return { key: 'trim', nap: 'vFinish.w', vertex: vertex(bump), declare: DECLARE, swaps: SWAPS, surface: 'totalEmissiveRadiance += vGlow;\ndiffuseColor.a = max(diffuseColor.a, uSolid);', uniforms: { uCells: { value: cells }, uSheet: { value: sheet }, uLamps, uGlow } };
}

export function createCoats(light: Pick<CabinLight, 'coat'>, marks: SheetMarks, { of }: Pick<CabinPictures, 'of'>, lampUniforms: LampUniforms, hands: Readonly<Record<'right' | 'left', HandUniforms>>): Coats {
  const dress = trimDress(marks, of['sheet-surface'], lampUniforms), { factor, units } = TRIM.lifted;
  const trim = new THREE.MeshStandardMaterial({ name: 'Trim', normalMap: of['sheet-normal'], fog: false, blending: THREE.NoBlending });
  const stitch = new THREE.MeshStandardMaterial({ name: 'Stitch', normalMap: of['sheet-normal'], fog: false, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: factor, polygonOffsetUnits: units });
  for (const [material, solid] of [[trim, 1], [stitch, 0]] as const) light.coat(material, { ...dress, uniforms: { ...dress.uniforms, uSolid: { value: solid } } });
  const glove = (hand: HandUniforms): THREE.MeshStandardMaterial => {
    const material = new THREE.MeshStandardMaterial({ name: 'Glove', map: of['glove-colour'], normalMap: of['glove-normal'], roughnessMap: of['glove-orm'], aoMap: of['glove-orm'], metalness: 0, roughness: 1, fog: false });
    material.normalScale.set(WEAR.glove.relief, -WEAR.glove.relief);
    light.coat(material, { key: 'glove', hand: true, vertex: GLOVE_VERTEX, declare: GLOVE_DECLARE, swaps: GLOVE_SWAPS, surface: GLOVE_SURFACE, uniforms: { ...hand } });
    return material;
  };
  return { trim, stitch, right: glove(hands.right), left: glove(hands.left) };
}
