import * as THREE from 'three';
import { lerp, mod, smoothstep } from '../../sim/math.ts';
import { freshParts, type Craft, type CraftParts } from '../../sim/mirage/craft.ts';
import { flameOf } from '../fx/craft-trail.ts';
import type { Dressing } from './car-coat.ts';
import { FACE_CODE, WRAP } from './car-livery.ts';
import { createMarkUniforms, MARK_CELLS, MARKS, type MarkUniforms } from './car-marks.ts';
import { HOW_OPEN } from './craft-lids.ts';
import { CRAFT, CRAFT_PLACES, type Point } from './craft-pose.ts';
import { glslNumber, glslVector } from './mirage/glsl.ts';

export const CRAFT_KIND = { part: 0, hole: 1, left: 2, right: 3, tail: 4, plain: 5, hot: 6, hinge: 7, steel: 8, lid: 16 } as const;

export const CRAFT_COAT = {
  aside: [0, 20, 20],
  nearer: { lid: 0.02, hinge: 0.032, opening: 0.03, far: 0.0004 },
  steel: 0.85,
  hinge: 0.35,
  hole: 0.0035,
  lamp: {
    red: [1, 0.035, 0.014], green: [0.02, 1, 0.26], white: [1, 0.95, 0.88],
    slim: 0.0011, glass: 0.06, rough: 0.09, edge: 0.25, day: 0.35, wing: 3.2, flash: 7,
    spill: { soft: 0.0016, wing: 0.00065, flash: 0.0016, bare: 0.02 },
  },
  fire: { colour: [1, 0.54, 0.24], long: 1.9, strength: 0.2, soft: 0.06, lean: 0.3, bare: 0.04, day: 0.3 },
  hot: { cool: [0.74, 0.68, 0.6], burnt: [0.33, 0.265, 0.22], from: 0.25, dull: 0.07, glow: [1, 0.34, 0.09], strength: 0.9, inner: [0.25, 0.9] },
  flash: { metres: 75, beats: [0, 11], wide: 4.5 },
  lit: { wings: [0.84, 1], tail: [0.72, 1], flame: [0, 0.22] },
  marks: [
    { mark: 'wordmark', at: [1.86, 0.205], width: 0.94, turn: 20 },
    { mark: 'number', at: [-1.74, 0.02], width: 0.56, turn: 0 },
  ],
} as const;

const { aside, nearer, steel, hinge, hole, lamp, fire, hot, flash, lit } = CRAFT_COAT, { lamps } = CRAFT;
const beyond = ([x, y, z]: Point): Point => [x + aside[0], y + aside[1], z + aside[2]];

export interface CraftLight {
  readonly uCraftLight: THREE.IUniform<THREE.Vector3>;
  readonly uCraftJet: THREE.IUniform<THREE.Vector3>;
}

export function createCraftLight([dx, dy, dz]: Point = [0, 0, 0]): CraftLight {
  const [x, y, z] = CRAFT_PLACES.burner;
  return { uCraftLight: { value: new THREE.Vector3() }, uCraftJet: { value: new THREE.Vector3(x + dx, y + dy, z + dz) } };
}

export function flashAt(metres: number): number {
  const at = mod(metres, flash.metres);
  return flash.beats.reduce<number>((most, beat) => {
    const left = Math.max(1 - ((at - beat - flash.wide) / flash.wide) ** 2, 0);
    return Math.max(most, left * left);
  }, 0);
}

const air: { kind: Craft['kind']; thrust: number; parts: CraftParts } = { kind: 'plane', thrust: 0, parts: freshParts() }, sea: typeof air = { ...air, kind: 'boat' };

export function lightCraft({ uCraftLight: { value } }: CraftLight, parts: CraftParts, thrust: number, metres: number): void {
  air.thrust = sea.thrust = thrust;
  air.parts = sea.parts = parts;
  const { wings, tail, hull } = parts, flame = lerp(flameOf(air), flameOf(sea), hull);
  value.set(smoothstep(...lit.flame, flame) * (0.5 + 0.5 * flame), smoothstep(...lit.wings, wings), flashAt(metres) * smoothstep(...lit.tail, tail));
}

const is = (kind: number, name = 'craftKind'): string => `(${name} > ${glslNumber(kind - 0.5)} && ${name} < ${glslNumber(kind + 0.5)})`;

const VERTEX = {
  declare: 'attribute vec4 aCraft;\nvarying vec4 vCraft;',
  body: `vCraft = aCraft;
#ifdef USE_SKINNING
  vec3 craftEye = (cameraPosition - (modelMatrix * vec4((boneMatX * vec4(position, 1.0)).xyz, 1.0)).xyz) * mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz)) * mat3(boneMatX);
  float craftFar = length(craftEye), craftLid = step(${glslNumber(CRAFT_KIND.lid - 0.5)}, aCraft.w);
  vRestNormal = vec3(normal.xyz);
  vRestView = craftEye;
  vCraft.w = aCraft.w - ${glslNumber(CRAFT_KIND.lid)} * craftLid;
  if (vCraft.w > ${glslNumber(CRAFT_KIND.left - 0.5)} && vCraft.w < ${glslNumber(CRAFT_KIND.tail + 0.5)}) {
    float craftGrown = max(1.0, craftFar * ${glslNumber(lamp.slim / lamps.wing.radius)});
    transformed += aCraft.xyz * (craftGrown - 1.0);
    vCraft.x = 1.0 / craftGrown;
  } else if (craftLid > 0.5) {
    float craftNearer = ${glslNumber(nearer.lid)};
    if ${is(CRAFT_KIND.hole, 'vCraft.w')} {
      craftNearer = boneMatX[0][${HOW_OPEN}] * ${glslNumber(nearer.opening)};
    } else if ${is(CRAFT_KIND.hinge, 'vCraft.w')} {
      craftNearer = ${glslNumber(nearer.hinge)};
      transformed -= aCraft.xyz * (1.0 - smoothstep(0.0, ${glslNumber(hinge)}, sqrt(max(3.0 - boneMatX[0][0] - boneMatX[1][1] - boneMatX[2][2], 0.0))));
      vCraft.w = ${glslNumber(CRAFT_KIND.part)};
    }
    transformed += craftEye / max(craftFar, 0.001) * (craftNearer + craftFar * ${glslNumber(nearer.far)});
  }
#endif`,
} as const;

const DECLARE = `
varying vec4 vCraft;
uniform vec3 uCraftLight;
uniform vec3 uCraftJet;
uniform mat4 modelMatrix;`;

const SURFACE = `
float craftKind = vCraft.w, craftDark = mix(${glslNumber(lamp.day)}, 1.0, uCarNight);
bool craftSteel = ${is(CRAFT_KIND.steel)}, craftPlain = craftSteel || ${is(CRAFT_KIND.plain)};
if (craftPlain) {
  diffuseColor.rgb = vec3(vCraft.x);
  roughnessFactor = vCraft.y;
  metalnessFactor = craftSteel ? ${glslNumber(steel)} : 0.0;
  normal = nonPerturbedNormal;
} else if ${is(CRAFT_KIND.hot)} {
  diffuseColor.rgb *= mix(${glslVector(hot.cool)}, ${glslVector(hot.burnt)}, smoothstep(${glslNumber(hot.from)}, 1.0, vCraft.x));
  roughnessFactor += ${glslNumber(hot.dull)};
} else if (craftKind > ${glslNumber(CRAFT_KIND.left - 0.5)}) {
  vec3 craftGlass = craftKind > ${glslNumber(CRAFT_KIND.tail - 0.5)} ? ${glslVector(lamp.white)} : craftKind > ${glslNumber(CRAFT_KIND.right - 0.5)} ? ${glslVector(lamp.green)} : ${glslVector(lamp.red)};
  float craftBulb = max(dot(nonPerturbedNormal, normalize(vViewPosition)), 0.0);
  normal = nonPerturbedNormal;
  diffuseColor.rgb = craftGlass * ${glslNumber(lamp.glass)};
  roughnessFactor = ${glslNumber(lamp.rough)};
  metalnessFactor = 0.0;
  totalEmissiveRadiance += craftGlass * (craftKind > ${glslNumber(CRAFT_KIND.tail - 0.5)} ? uCraftLight.z * ${glslNumber(lamp.flash)} : uCraftLight.y * ${glslNumber(lamp.wing)}) * mix(${glslNumber(lamp.edge)}, 1.0, craftBulb * craftBulb) * vCraft.x * craftDark;
} else if (vRest.y > ${glslNumber(aside[1] / 2)}) {
  vec3 craftHere = vec3(abs(vRest.x), vRest.yz), craftTip = craftHere - ${glslVector(beyond(lamps.wing.at))}, craftTop = craftHere - ${glslVector(beyond(lamps.tail.at))};
  totalEmissiveRadiance += (diffuseColor.rgb + ${glslNumber(lamp.spill.bare)}) * craftDark * coatShade * ((vRest.x > 0.0 ? ${glslVector(lamp.red)} : ${glslVector(lamp.green)}) * uCraftLight.y * ${glslNumber(lamp.spill.wing)} / (dot(craftTip, craftTip) + ${glslNumber(lamp.spill.soft)}) + ${glslVector(lamp.white)} * uCraftLight.z * ${glslNumber(lamp.spill.flash)} / (dot(craftTop, craftTop) + ${glslNumber(lamp.spill.soft)}));
}`;

const SETTLED = `
#ifdef USE_CLEARCOAT
  if (craftPlain) material.clearcoat = 0.0;
#endif
vec3 craftRay = (vec4(vViewPosition, 0.0) * viewMatrix).xyz, craftPlace = (cameraPosition - craftRay - modelMatrix[3].xyz) * mat3(modelMatrix);
vec3 craftNormal = (vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz * mat3(modelMatrix), craftView = craftRay * mat3(modelMatrix);
if (uCraftLight.x > 0.0) {
  vec3 craftGap = vec3(uCraftJet.xy, clamp(craftPlace.z, uCraftJet.z - ${glslNumber(fire.long)}, uCraftJet.z)) - craftPlace;
  float craftReach = dot(craftGap, craftGap), craftLean = clamp(mix(${glslNumber(fire.lean)}, 1.0, dot(craftNormal, craftGap) / sqrt(craftReach + 0.0001)), 0.0, 1.0), craftFire = uCraftLight.x * mix(${glslNumber(fire.day)}, 1.0, uCarNight);
  totalEmissiveRadiance += (diffuseColor.rgb + ${glslNumber(fire.bare)}) * ${glslVector(fire.colour)} * craftFire * ${glslNumber(fire.strength)} * craftLean / (craftReach + ${glslNumber(fire.soft)}) * coatShade;
  if ${is(CRAFT_KIND.hot)} {
    vec2 craftOff = craftPlace.xy - uCraftJet.xy;
    totalEmissiveRadiance += ${glslVector(hot.glow)} * ${glslNumber(hot.strength)} * craftFire * craftFire * vCraft.x * smoothstep(${glslNumber(hot.inner[0])}, ${glslNumber(hot.inner[1])}, -dot(craftNormal.xy, craftOff) / max(length(craftOff), 0.001));
  }
}
#define vRest craftPlace
#define vRestNormal craftNormal
#define vRestView craftView`;

const FINISH = `#undef vRest
#undef vRestNormal
#undef vRestView`, HOLE = `if ${is(CRAFT_KIND.hole)} gl_FragColor.rgb = vec3(${glslNumber(hole)});`;

const WRAPPED = 'wrapAt(vRest, restAcross, restDown,', PLACED = 'wrapAt(vCraft.xyz, dFdx(vCraft.xyz), dFdy(vCraft.xyz),';

export const craftDressing = (fitted: Dressing, light: CraftLight): Dressing => ({
  ...fitted,
  key: `${fitted.key}-craft`,
  declare: `${fitted.declare}${DECLARE}`,
  surface: `${fitted.surface.replace(WRAPPED, PLACED)}${SURFACE}`,
  settled: `${fitted.settled ?? ''}${SETTLED}`,
  finish: `${FINISH}\n${fitted.finish ?? ''}\n${HOLE}`,
  vertex: { declare: `${fitted.vertex?.declare ?? ''}\n${VERTEX.declare}`, body: `${fitted.vertex?.body ?? ''}\n${VERTEX.body}` },
  uniforms: { ...fitted.uniforms, ...light },
});

export const wrapped = ({ surface }: Dressing): boolean => surface.includes(WRAPPED);

const stampsOf = ({ uniforms: { tMarks, uMarkAt, uMarkCell, uMarkKind, uMarks } }: Dressing): MarkUniforms | null => (tMarks && uMarkAt && uMarkCell && uMarkKind && uMarks ? { tMarks, uMarkAt, uMarkCell, uMarkKind, uMarks } : null);

const TURNS = CRAFT_COAT.marks.map(({ mark, at: [x, z], width, turn }) => {
  const [left, top] = MARK_CELLS[mark].box, angle = turn * Math.PI / 180;
  return { cell: [left / MARKS.width, top / MARKS.height] as const, at: [x + aside[0], z + aside[2], Math.cos(angle) / width, Math.sin(angle) / width] as const };
});

export interface WingMarks {
  readonly uniforms: MarkUniforms;
  follow(): void;
}

export function wingMarks(fitted: Dressing): WingMarks | null {
  const car = stampsOf(fitted), own = createMarkUniforms(null);
  if (!car) return null;
  const copy = (from: number, to: number): boolean => {
    const at = car.uMarkAt.value[from], cell = car.uMarkCell.value[from], kind = car.uMarkKind.value[from];
    if (!at || !cell || !kind) return false;
    own.uMarkAt.value[to]?.copy(at);
    own.uMarkCell.value[to]?.copy(cell);
    own.uMarkKind.value[to]?.copy(kind);
    return true;
  };
  return {
    uniforms: own,
    follow() {
      const count = Math.min(car.uMarks.value, WRAP.marks - TURNS.length);
      let placed = 0;
      for (let i = 0; i < count; i++) if (copy(i, placed)) placed += 1;
      for (const { cell: [u, v], at } of TURNS) {
        const like = car.uMarkCell.value.findIndex((cell, i) => i < count && cell.x === u && cell.y === v), kind = own.uMarkKind.value[placed];
        if (like < 0 || !kind || !copy(like, placed)) continue;
        own.uMarkAt.value[placed]?.set(...at);
        kind.x = FACE_CODE.deck;
        placed += 1;
      }
      own.uMarks.value = placed;
      own.tMarks.value = car.tMarks.value;
    },
  };
}

const WRAPS: readonly { readonly names: RegExp; readonly at: (x: number, y: number, z: number) => Point }[] = [
  { names: /^Winglet/, at: () => [1, 0.4, 0.3] },
  { names: /^(Wing|Flap|Aileron)/, at: (x, _, z) => [1, 0.48 + 0.45 * (z + 0.3), 1.6 - x] },
  { names: /^(Fin|Rudder|LampTail)/, at: (_, y, z) => [1, 0.45 + 0.5 * (y - CRAFT.fin.base[1]), z + 0.78] },
  { names: /^Canard/, at: (x) => [1, 0.5, 0.2 - 2.2 * (x - CRAFT.canard.at[0])] },
  { names: /^Sponson/, at: (_, y, z) => [1, y + 0.55, z] },
];

export function wrapPlace(name: string, x: number, y: number, z: number): Point {
  return WRAPS.find(({ names }) => names.test(name))?.at(Math.abs(x), y, z) ?? [x, y, z];
}
