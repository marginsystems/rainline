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

export const CRAFT_KIND = { part: 0, hole: 1, left: 2, right: 3, tail: 4, plain: 5, hot: 6, hinge: 7, steel: 8, taut: 9, lid: 16 } as const;

export const CRAFT_COAT = {
  aside: [0, 20, 20],
  nearer: { taut: 0.01, lid: 0.02, hinge: 0.032, opening: 0.03, far: 0.0004 },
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
  skin: {
    line: { width: 0.0045, dark: 0.5, rough: 0.35, shade: 0.6 },
    sheet: { high: 0.0014 },
    rivet: { step: 0.045, beside: 0.017, radius: 0.0052, dark: 0.3, seen: [0.75, 1.4] },
    frames: { wing: 0.45, canard: 0.34, fin: 0.27, intake: 9, float: 0.46 },
    wing: { lead: [0.918, 0.3], chord: 1.778, spars: [0.2, 0.58] },
    fin: { lead: [-0.79, 0.5], chord: 1.18, spars: [0.3, 0.66] },
    edge: { bend: [22, 95], seen: [0.45, 1.1], share: 0.5, tone: 0.55, bare: 0.075, rough: 0.16, shade: 0.3 },
    wet: { from: 0.02, tall: 0.13, long: 2.6, around: 17, dark: 0.68, rough: 0.07, bead: { size: 0.011, light: 0.22, share: 0.35 } },
    soot: { reach: [0.17, 0.5], share: 0.78, tone: 0.16, rough: 0.3, shade: 0.55, by: [0.1, 0.7] },
  },
  marks: [
    { mark: 'wordmark', at: [1.86, 0.205], width: 0.94, turn: 20 },
    { mark: 'number', at: [-1.74, 0.02], width: 0.56, turn: 0 },
  ],
} as const;

const { aside, nearer, steel, hinge, hole, lamp, fire, hot, flash, lit, skin } = CRAFT_COAT, { lamps } = CRAFT;
const beyond = ([x, y, z]: Point): Point => [x + aside[0], y + aside[1], z + aside[2]];

export interface CraftLight {
  readonly uCraftLight: THREE.IUniform<THREE.Vector3>;
  readonly uCraftJet: THREE.IUniform<THREE.Vector3>;
  readonly uCraftWear: THREE.IUniform<THREE.Vector2>;
}

export function createCraftLight([dx, dy, dz]: Point = [0, 0, 0]): CraftLight {
  const [x, y, z] = CRAFT_PLACES.burner;
  return { uCraftLight: { value: new THREE.Vector3() }, uCraftJet: { value: new THREE.Vector3(x + dx, y + dy, z + dz) }, uCraftWear: { value: new THREE.Vector2() } };
}

export function flashAt(metres: number): number {
  const at = mod(metres, flash.metres);
  return flash.beats.reduce<number>((most, beat) => {
    const left = Math.max(1 - ((at - beat - flash.wide) / flash.wide) ** 2, 0);
    return Math.max(most, left * left);
  }, 0);
}

const air: { kind: Craft['kind']; thrust: number; parts: CraftParts } = { kind: 'plane', thrust: 0, parts: freshParts() }, sea: typeof air = { ...air, kind: 'boat' };

export function lightCraft({ uCraftLight: { value }, uCraftWear: { value: worn } }: CraftLight, parts: CraftParts, thrust: number, metres: number): void {
  air.thrust = sea.thrust = thrust;
  air.parts = sea.parts = parts;
  const { wings, tail, hull, jet } = parts, flame = lerp(flameOf(air), flameOf(sea), hull);
  value.set(smoothstep(...lit.flame, flame) * (0.5 + 0.5 * flame), smoothstep(...lit.wings, wings), flashAt(metres) * smoothstep(...lit.tail, tail));
  worn.set(hull, smoothstep(...skin.soot.by, jet));
}

const is = (kind: number, name = 'craftKind'): string => `(${name} > ${glslNumber(kind - 0.5)} && ${name} < ${glslNumber(kind + 0.5)})`;

const VERTEX = {
  declare: 'attribute vec4 aCraft;\nvarying vec4 vCraft;\nfloat craftSlip = 0.0;',
  body: `vCraft = aCraft;
#ifdef USE_SKINNING
  vec3 craftEye = (cameraPosition - (modelMatrix * vec4((boneMatX * vec4(position, 1.0)).xyz, 1.0)).xyz) * mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz)) * mat3(boneMatX);
  float craftFar = length(craftEye), craftLid = step(${glslNumber(CRAFT_KIND.lid - 0.5)}, aCraft.w);
  vRestNormal = vec3(normal.xyz);
  vRestView = craftEye;
  vCraft.w = aCraft.w - ${glslNumber(CRAFT_KIND.lid)} * craftLid;
  if ${is(CRAFT_KIND.taut, 'vCraft.w')} {
    float craftTaut = boneMatX[0][${HOW_OPEN}] * uv.x;
    vRestNormal = normalize(mix(aCraft.xyz, normal.xyz, craftTaut));
    vNormal = normalize(normalMatrix * vRestNormal);
    vCraft = vec4(aRest, ${glslNumber(CRAFT_KIND.part)});
    craftSlip = craftTaut * (${glslNumber(nearer.taut)} / max(craftFar, ${glslNumber(nearer.taut * 2)}) + ${glslNumber(nearer.far)});
  } else if (vCraft.w > ${glslNumber(CRAFT_KIND.left - 0.5)} && vCraft.w < ${glslNumber(CRAFT_KIND.tail + 0.5)}) {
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

const PROJECTED = '#include <project_vertex>', SLIPPED = `${PROJECTED}
vec4 craftSlid = projectionMatrix * vec4(mvPosition.xyz * (1.0 - craftSlip), 1.0);
gl_Position.z = craftSlid.z / craftSlid.w * gl_Position.w;`;

export function slipped(source: string): string {
  if (!source.includes(PROJECTED)) throw new Error('The paint of the craft kit has nowhere to slip forward');
  return source.replace(PROJECTED, () => SLIPPED);
}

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

const { line, sheet, rivet, frames, edge, wet, soot } = skin;
const n = glslNumber;

const SKIN_DECLARE = `
uniform vec2 uCraftWear;
float craftHash(vec2 p){
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float craftNoise(vec2 p){
  vec2 cell = floor(p), at = fract(p);
  at = at * at * (3.0 - 2.0 * at);
  return mix(mix(craftHash(cell), craftHash(cell + vec2(1.0, 0.0)), at.x), mix(craftHash(cell + vec2(0.0, 1.0)), craftHash(cell + vec2(1.0, 1.0)), at.x), at.y);
}
float craftLine(float far, float pixel){
  return (1.0 - smoothstep(${n(line.width / 2)}, ${n(line.width / 2)} + pixel, far)) * min(${n(line.width)} / max(pixel, 0.0001), 1.0);
}`;

const SKIN = `
vec3 craftTurnX = dFdx(nonPerturbedNormal), craftTurnY = dFdy(nonPerturbedNormal), craftStepX = -dFdx(vViewPosition), craftStepY = -dFdy(vViewPosition), craftMoveX = dFdx(vRest), craftMoveY = dFdy(vRest);
if (craftKind < 0.5) {
  float craftPixel = max(length(craftStepX), length(craftStepY)), craftTurn = max(length(craftTurnX), length(craftTurnY)), craftRough = 0.0;
  float craftWorn = smoothstep(${n(edge.bend[0])}, ${n(edge.bend[1])}, craftTurn / max(craftPixel, 0.0001)) * (1.0 - smoothstep(${n(edge.seen[0])}, ${n(edge.seen[1])}, craftTurn));
  if (vRest.y > ${n(aside[1] / 2)}) {
    vec3 craftHand = vec3(vRest.x < 0.0 ? -1.0 : 1.0, 1.0, 1.0), craftAt = vec3(vRest.x, vRest.y - ${n(aside[1])}, vRest.z - ${n(aside[2])}) * craftHand, craftX = craftMoveX * craftHand, craftY = craftMoveY * craftHand;
    vec3 craftRun = vec3(0.0, 0.0, 1.0), craftSpar = vec3(0.0);
    vec2 craftSpars = vec2(9.0);
    float craftPitch = ${n(frames.float)}, craftAlong = craftAt.z, craftNails = 1.0;
    bool craftFloat = craftAt.y < 0.18 && craftAt.x > 1.0;
    if (craftFloat || craftAt.x < 0.6) {
      craftNails = 0.0;
    } else if (craftAt.z > 1.0) {
      craftRun = vec3(1.0, 0.0, 0.0);
      craftPitch = ${n(frames.canard)};
    } else if (craftAt.y > 0.83 && craftAt.x < 1.2) {
      craftRun = vec3(0.0, 1.0, 0.0);
      craftPitch = ${n(frames.fin)};
      float craftLead = ${n(skin.fin.lead[0])} - ${n(skin.fin.lead[1])} * craftAt.y, craftChord = ${n(skin.fin.chord)} - ${n(skin.fin.lead[1])} * craftAt.y;
      craftSpars = abs(vec2(craftLead - craftAt.z) - craftChord * vec2(${n(skin.fin.spars[0])}, ${n(skin.fin.spars[1])}));
      craftSpar = vec3(0.0, 0.0, 1.0);
    } else if (craftAt.y > 0.47 && craftAt.x < 1.2) {
      craftPitch = ${n(frames.intake)};
      craftNails = 0.0;
    } else {
      craftRun = vec3(1.0, 0.0, 0.0);
      craftPitch = ${n(frames.wing)};
      float craftLead = ${n(skin.wing.lead[0])} - ${n(skin.wing.lead[1])} * craftAt.x, craftChord = ${n(skin.wing.chord)} - ${n(skin.wing.lead[1])} * craftAt.x;
      craftSpars = abs(vec2(craftLead - craftAt.z) - craftChord * vec2(${n(skin.wing.spars[0])}, ${n(skin.wing.spars[1])}));
      craftSpar = vec3(0.0, 0.0, 1.0);
    }
    vec2 craftRise = vec2(dot(craftRun, craftX), dot(craftRun, craftY));
    float craftCell = fract(dot(craftRun, craftAt) / craftPitch), craftFar = (0.5 - abs(craftCell - 0.5)) * craftPitch, craftNear = min(craftSpars.x, craftSpars.y);
    float craftSeam = max(craftLine(craftFar, length(craftRise)), craftLine(craftNear, length(vec2(dot(craftSpar, craftX), dot(craftSpar, craftY))) + 0.0001));
    vec2 craftNail = vec2(craftFar - ${n(rivet.beside)}, (fract(craftAlong / ${n(rivet.step)}) - 0.5) * ${n(rivet.step)}), craftStud = vec2(craftNear - ${n(rivet.beside)}, (fract(dot(craftRun, craftAt) / ${n(rivet.step)}) - 0.5) * ${n(rivet.step)});
    float craftDot = (1.0 - smoothstep(${n(rivet.radius)} - craftPixel * 0.5, ${n(rivet.radius)} + craftPixel * 0.5, min(length(craftNail), length(craftStud)))) * craftNails * (1.0 - smoothstep(${n(rivet.seen[0])}, ${n(rivet.seen[1])}, craftPixel / ${n(rivet.radius)}));
    vec2 craftSlope = craftRise * (1.0 - 2.0 * craftCell) * ${n(4 * sheet.high)} / craftPitch;
    vec3 craftOver = cross(craftStepY, nonPerturbedNormal), craftDown = cross(nonPerturbedNormal, craftStepX);
    float craftWide = dot(craftStepX, craftOver);
    vec3 craftLean = (craftSlope.x * craftOver + craftSlope.y * craftDown) / (craftWide < 0.0 ? min(craftWide, -1e-9) : max(craftWide, 1e-9));
    normal = normalize(normal - craftLean);
    nonPerturbedNormal = normalize(nonPerturbedNormal - craftLean);
#ifdef USE_CLEARCOAT
    clearcoatNormal = nonPerturbedNormal;
#endif
    float craftDim = max(craftSeam, craftDot * ${n(rivet.dark)});
    diffuseColor.rgb *= mix(1.0, ${n(line.dark)}, craftDim);
    craftRough += ${n(line.rough)} * craftDim;
    coatShade *= mix(1.0, ${n(line.shade)}, craftDim);
    if (craftFloat && uCraftWear.x > 0.0) {
      float craftHigh = clamp((craftAt.y - ${n(wet.from)}) / ${n(wet.tall)}, 0.0, 1.0), craftStreak = craftNoise(vec2(craftAt.z * ${n(wet.long)}, (craftAt.x + craftAt.y) * ${n(wet.around)})) - 0.5;
      float craftFilm = smoothstep(-0.12, 0.12, uCraftWear.x * 1.6 - 0.6 - craftHigh * 0.72 + craftStreak);
      vec2 craftGrid = vec2(craftAt.z, craftAt.x + craftAt.y) / ${n(wet.bead.size)}, craftPlot = floor(craftGrid);
      float craftDrop = (1.0 - smoothstep(0.12, 0.34, length(fract(craftGrid) - 0.5 - (vec2(craftHash(craftPlot), craftHash(craftPlot + 7.0)) - 0.5) * 0.3))) * step(1.0 - ${n(wet.bead.share)}, craftHash(craftPlot + 19.0)) * (1.0 - craftFilm) * uCraftWear.x * (1.0 - smoothstep(0.25, 0.55, craftPixel / ${n(wet.bead.size)}));
      diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, ${n(wet.dark)}, craftFilm), vec3(${n(wet.bead.light)}), craftDrop * 0.5);
      roughnessFactor = mix(roughnessFactor, ${n(wet.rough)}, max(craftFilm, craftDrop));
    }
  } else {
    vec2 craftOff = vRest.xy - uCraftJet.xy;
    float craftSoot = uCraftWear.y * (1.0 - smoothstep(${n(soot.reach[0])}, ${n(soot.reach[1])}, length(craftOff))) * ${n(soot.share)} * (0.6 + 0.4 * craftNoise(craftOff * 11.0));
    diffuseColor.rgb *= mix(1.0, ${n(soot.tone)}, craftSoot);
    craftRough = ${n(soot.rough)} * craftSoot;
    coatShade *= mix(1.0, ${n(soot.shade)}, craftSoot);
    craftWorn = 0.0;
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${n(edge.tone)} + ${n(edge.bare)}, craftWorn * ${n(edge.share)});
  coatShade *= 1.0 - craftWorn * ${n(edge.shade)};
  roughnessFactor = min(roughnessFactor + craftRough + craftWorn * ${n(edge.rough)}, 1.0);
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

export const craftDressing = (fitted: Dressing, light: CraftLight, skinned = false): Dressing => ({
  ...fitted,
  key: `${fitted.key}-craft${skinned ? '-skinned' : ''}`,
  declare: `${fitted.declare}${DECLARE}${skinned ? SKIN_DECLARE : ''}`,
  surface: `${fitted.surface.replace(WRAPPED, PLACED)}${SURFACE}${skinned ? SKIN : ''}`,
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
