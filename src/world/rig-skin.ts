import * as THREE from 'three';
import { CAR_SHADE, CAR_SHADE_DECLARE, carShade, TRAFFIC_MIRROR } from './car-shade.ts';
import { LAND_MIRROR_GLSL } from './land-mirror.ts';
import { inksOf, markRows, MOST_INKS, MOST_MARKS, rigSheets, shadeWindow, type RigFace, type RigName } from './rig-dress.ts';
import { grimeTexture } from './rig-grime.ts';
import { RIG_WHEEL, RIG_WHEEL_GLSL, rigWheelRows } from './rig-wheel.ts';
import { TRAFFIC_LAMPS } from './traffic-lamps.ts';
import { PLATES, sharedPlates } from './traffic-plates.ts';

export const RIG_SKIN = {
  rigs: { truck: 0, van: 1, bus: 2 },
  roles: { trim: 0, tyre: 1, inside: 2, lamp: 3, front: 4 },
  plates: {
    truck: [[0.447, 0.5835, 0.288, 0.151], [-0.211, 0.6015, 0.29, 0.153]],
    van: [[0.0065, 0.422, 0.311, 0.162], [0.006, 0.467, 0.306, 0.164]],
    bus: [[0, -9, 1, 1], [0.0105, 0.685, 0.479, 0.212]],
  },
  box: { z: 1.12, y: 0.88, first: 2.86, panel: 0.945, bulge: 0.05, plain: [0.4, 0.385, 0.345] },
  canvas: { bulge: 0.34, crease: 5, hem: 1.075, eyelets: 1.03, every: 0.236, eyelet: 0.011, line: 0.004, dark: 0.7, rough: 0.82, seams: 0.55 },
  screens: { truck: [1.0, 1.45, 2.1, 0.95], van: [1.06, 1.36, 1.83, 0.83], bus: [0.5, 1.3, 2.2, 0.98] },
  grime: { broad: 0.43, fine: 1.9 },
  paint: { rough: 0.25, box: 0.44, cloudy: 0.14, uneven: 0.22, bleach: 0.1, bleachTop: 0.2, chalk: 1.1, wave: 0.028, pale: [0.2, 0.45, 0.86] },
  dirt: { colour: [0.158, 0.134, 0.105], low: [0.3, 1.35], sill: 0.74, spray: 0.6, behind: 0.46, reach: [0.95, 0.62], film: 0.56, top: 0.58, most: 0.88, rough: 0.92, filth: [0.7, 0.62], even: 0.32, cloudy: 0.6, runs: 0.52, foot: [0.9, 1.6, 0.4] },
  streaks: { box: 0.66, cab: 0.36, tint: [0.36, 0.31, 0.25], from: 2.8, fall: 1.5, least: 0.5 },
  roof: { rough: 0.8, edge: [0.25, 0.7], dull: 0.66, metal: 0.85, dust: 0.45 },
  below: { high: [0.72, 0.92], wide: [0.96, 1.04], front: [0.9, 1.1], room: 0.5 },
  gap: { tint: [0.17, 0.14, 0.115], strength: 1.15 },
  rust: [0.11, 0.04, 0.016],
  ink: { cream: [0.42, 0.4, 0.34], amber: [0.75, 0.36, 0.03], amberDay: 0.3, amberNight: 1.1, white: [0.44, 0.43, 0.4], red: [0.32, 0.03, 0.022], black: [0.02, 0.02, 0.021], light: 0.17, least: 0.74, most: 0.95, chipped: [0.78, 0.86], chip: 0.34 },
  inside: { room: 0.24, seat: [0.13, 0.024, 0.02], frame: [0.045, 0.045, 0.047], dark: [0.022, 0.4], brighter: 3.6, lit: [0.5, 0.4, 0.27] },
  lens: { rear: [0.34, 0.014, 0.01], ribs: 0.012, rough: 0.16, dayGlow: 0.05, nightGlow: 0.55, brake: 1.7, bowl: 0.55, amber: [0.5, 0.2, 0.02], red: [1, 0.018, 0.008], side: [0.34, 0.13, 0.012] },
  plastic: { lift: 0.014, dirt: [0.13, 0.12, 0.106], dust: 0.42, metal: 0.8, bare: [0.07, 0.24], dull: 2.2, board: [2.2, 0.12, 0.5] },
  room: { low: 0.36, from: 0.1, to: 2.2, under: 0.55, shade: 0.8 },
  glass: { mirror: 0.06, gain: [1.3, 0.9], tint: [0.012, 0.017, 0.016], cover: 0.46, bus: 0.62, rough: 0.05, dust: 0.2, lens: 0.05, least: 0.02, away: [44, 62], shut: 0.95 },
  sparkle: 2.4,
  reflection: 0.8,
} as const;

export type RigCoat = 'paint' | 'fitted' | 'glass';
export type RigRole = keyof typeof RIG_SKIN.roles;

export interface RigUniforms {
  readonly tGrime: THREE.IUniform<THREE.Texture>;
  readonly tShade: THREE.IUniform<THREE.Texture>;
  readonly tLetters: THREE.IUniform<THREE.Texture>;
  readonly tPlates: THREE.IUniform<THREE.Texture>;
  readonly uRig: THREE.IUniform<THREE.Vector4>;
  readonly uHubs: THREE.IUniform<THREE.Vector3>;
  readonly uWheel: THREE.IUniform<THREE.Vector4[]>;
  readonly uShadeAt: THREE.IUniform<THREE.Vector4[]>;
  readonly uMark: THREE.IUniform<THREE.Vector4[]>;
  readonly uMarkCell: THREE.IUniform<THREE.Vector4[]>;
  readonly uMarkHow: THREE.IUniform<THREE.Vector4[]>;
  readonly uInk: THREE.IUniform<THREE.Color[]>;
  readonly uPlateAt: THREE.IUniform<THREE.Vector4[]>;
  readonly uLampAt: THREE.IUniform<THREE.Vector4[]>;
  readonly uScreen: THREE.IUniform<THREE.Vector4>;
}

const FACES: readonly RigFace[] = ['left', 'right', 'front', 'rear'];

export function rigUniforms(name: RigName, running: boolean): RigUniforms {
  const { letters, shade } = rigSheets(), marks = markRows(name), { head, tail } = TRAFFIC_LAMPS[name];
  return {
    tGrime: { value: grimeTexture() },
    tShade: { value: shade },
    tLetters: { value: letters },
    tPlates: { value: sharedPlates() },
    uRig: { value: new THREE.Vector4(RIG_SKIN.rigs[name], 0, running ? 1 : 0, 0) },
    uHubs: { value: new THREE.Vector3(...RIG_WHEEL.hubs[name]) },
    uWheel: { value: rigWheelRows(name) },
    uShadeAt: { value: FACES.map((face) => shadeWindow(name, face)) },
    uMark: { value: marks.map(({ place }) => place) },
    uMarkCell: { value: marks.map(({ window }) => window) },
    uMarkHow: { value: marks.map(({ how }) => how) },
    uInk: { value: inksOf(name) },
    uPlateAt: { value: RIG_SKIN.plates[name].map((plate) => new THREE.Vector4(...plate)) },
    uLampAt: { value: [head, tail].map(([x, y, , wide, high]) => new THREE.Vector4(x, y, wide / 2, high / 2)) },
    uScreen: { value: new THREE.Vector4(...RIG_SKIN.screens[name]) },
  };
}

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const vec3 = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;
const range = (value: readonly number[]): string => value.map(glsl).join(', ');
const { grime, paint, dirt, streaks, roof, below, gap, ink, inside, lens, plastic, room, glass, box, canvas } = RIG_SKIN, { arch } = RIG_WHEEL;

const VARYINGS = `
varying vec3 vRigRest;
varying vec3 vRigWay;
flat varying vec4 vRig;
flat varying vec3 vRigUp;
flat varying vec3 vRigAhead;`;

const PAINT_VARYING = `
flat varying vec3 vRigPaint;`;

const vertexDeclare = (coat: RigCoat): string => `
attribute vec4 aRig;${coat === 'paint' ? '\nattribute vec3 aPaint;' : ''}
uniform vec3 uHubs;
uniform float uRole;${VARYINGS}${coat === 'paint' ? PAINT_VARYING : ''}
vec2 rigRolled(vec2 way, float turn){ return vec2(way.x * cos(turn) - way.y * sin(turn), way.x * sin(turn) + way.y * cos(turn)); }`;

const VERTEX_NORMAL = `
vRigWay = normal;
vRig = aRig;
bool rigWheel = abs(uRole - ${glsl(RIG_SKIN.roles.tyre)}) < 0.5;
if (rigWheel) objectNormal.yz = rigRolled(objectNormal.yz, aRig.w);`;

const vertexPlace = (coat: RigCoat): string => `
vRigRest = position;
if (rigWheel) {
  vec2 rigHub = vec2(uHubs.x, abs(position.z - uHubs.y) < abs(position.z - uHubs.z) ? uHubs.y : uHubs.z);
  transformed.yz = rigRolled(transformed.yz - rigHub, aRig.w) + rigHub;
}
mat4 rigStand = modelViewMatrix * instanceMatrix;
vRigUp = normalize(rigStand[1].xyz);
vRigAhead = normalize(rigStand[2].xyz);${coat === 'paint' ? '\nvRigPaint = aPaint;' : ''}`;

const FRAGMENT_DECLARE = `${VARYINGS}${CAR_SHADE_DECLARE}
uniform sampler2D tGrime;
uniform vec4 uRig;
uniform vec3 uHubs;
float rigShade = 1.0;
float rigRoom = 1.0;
float rigSky = 1.0;
${LAND_MIRROR_GLSL}
float rigDirt(vec3 rest, float face, float side, float top, float cloud, float runs, float low){
  vec2 reach = vec2(${range(dirt.reach)}), front = (rest.zy - vec2(uHubs.y - ${glsl(dirt.behind)}, uHubs.x + 0.1)) / reach, rear = (rest.zy - vec2(uHubs.z - ${glsl(dirt.behind)}, uHubs.x + 0.1)) / reach;
  float spray = side * max(exp(-dot(front, front)), exp(-dot(rear, rear))) * (0.55 + 0.9 * runs);
  float film = face > 2.5 ? 1.0 - 0.6 * smoothstep(0.6, 2.2, rest.y) : face > 1.5 ? 0.25 : 0.1;
  float filth = ${glsl(dirt.filth[0])} + ${glsl(dirt.filth[1])} * fract(vRig.y);
  return clamp(filth * (low * ${glsl(dirt.sill)} + spray * ${glsl(dirt.spray)} + film * ${glsl(dirt.film)} + top * ${glsl(dirt.top)}) * (${glsl(dirt.even)} + ${glsl(dirt.cloudy)} * cloud + ${glsl(dirt.runs)} * runs * (1.0 - top)), 0.0, ${glsl(dirt.most)});
}
float rigLow(vec3 rest, float cloud){ return 1.0 - smoothstep(${range(dirt.low)}, rest.y + (cloud - 0.5) * 0.8); }
float rigGround(vec3 rest, float under){ return mix(${glsl(room.low)}, 1.0, smoothstep(${glsl(room.from)}, ${glsl(room.to)}, rest.y)) * (1.0 - ${glsl(room.under)} * under); }
${RIG_WHEEL_GLSL}`;

const PLATE_GLSL = `
uniform sampler2D tPlates;
uniform vec4 uPlateAt[2];
bool rigPlate(inout vec3 colour, vec3 rest, float face, vec2 xStep, vec2 yStep){
  if (face < 1.5) return false;
  vec4 at = face < 2.5 ? uPlateAt[0] : uPlateAt[1];
  float turn = face < 2.5 ? 1.0 : -1.0;
  vec2 here = vec2((rest.x - at.x) * turn / at.z, (at.y - rest.y) / at.w) + 0.5;
  if (min(min(here.x, here.y), min(1.0 - here.x, 1.0 - here.y)) <= 0.0) return false;
  float number = floor(vRig.y + 0.001);
  vec2 share = vec2(${glsl(1 / PLATES.sheet.columns)}, ${glsl(1 / PLATES.sheet.rows)}), cell = vec2(mod(number, ${glsl(PLATES.sheet.columns)}), floor(number / ${glsl(PLATES.sheet.columns)} + 0.001));
  float letters = textureGrad(tPlates, (cell + clamp(here, 0.002, 0.998)) * share, vec2(xStep.x * turn / at.z, -yStep.x / at.w) * share, vec2(xStep.y * turn / at.z, -yStep.y / at.w) * share).r;
  colour = mix(vec3(0.46, 0.455, 0.43), vec3(0.014), letters);
  return true;
}`;

const PAINT_DECLARE = `${PAINT_VARYING}
uniform sampler2D tShade;
uniform sampler2D tLetters;
uniform vec4 uShadeAt[4];
uniform vec4 uMark[${MOST_MARKS}];
uniform vec4 uMarkCell[${MOST_MARKS}];
uniform vec4 uMarkHow[${MOST_MARKS}];
uniform vec3 uInk[${MOST_INKS}];${PLATE_GLSL}`;

const PAINTED = `
{
  vec3 raw = vColor.rgb, way = normalize(vRigWay) * faceDirection, rest = vRigRest;
  bool bus = uRig.x > 1.5, known = vRig.x > -0.5;
  float company = max(vRig.x, 0.0), side = smoothstep(0.4, 0.6, abs(way.x) / max(abs(way.x) + abs(way.z), 0.001)), top = smoothstep(0.78, 0.95, way.y), under = smoothstep(0.3, 0.9, -way.y);
  float face = side > 0.5 ? (way.x > 0.0 ? 0.0 : 1.0) : (way.z > 0.0 ? 2.0 : 3.0), along = side > 0.5 ? rest.z : rest.x;
  vec2 alongStep = vec2(dFdx(along), dFdy(along)), riseStep = vec2(dFdx(rest.y), dFdy(rest.y));
  vec4 sideAt = way.x > 0.0 ? uShadeAt[0] : uShadeAt[1], endAt = way.z > 0.0 ? uShadeAt[2] : uShadeAt[3];
  float shade = mix(texture2D(tShade, vec2(rest.x * endAt.x + endAt.y, endAt.z - rest.y * endAt.w)).r, texture2D(tShade, vec2(rest.z * sideAt.x + sideAt.y, sideAt.z - rest.y * sideAt.w)).r, side);
  vec2 plan = top > 0.5 ? rest.zx : vec2(along, rest.y);
  vec4 broad = texture2D(tGrime, plan * ${glsl(grime.broad)} + fract(vRig.y)), fine = texture2D(tGrime, plan * ${glsl(grime.fine)} + fract(vRig.y) * 3.1);
  float cloud = broad.r * 0.6 + fine.r * 0.4, cargo = 0.0, cloth = 0.0, within = 0.0, lamp = 0.0, plain = 1.0, rough = ${glsl(paint.rough)};
  int row = int(company + 0.5) * (bus ? 6 : 3);
  vec3 base = vRigPaint, one = uInk[row + 1], two = bus ? uInk[row + 1] : uInk[row + 2];
  shade = mix(shade, 1.0, top);
  if (bus) {
    bool room = (abs(rest.x) < 1.0 && rest.y > 0.5 && rest.y < 2.4 && abs(rest.z) < 4.9) || (side > 0.5 ? way.x * rest.x < 0.0 : way.z * rest.z < 0.0);
    base = uInk[row];
    if (raw.r > 0.9 && raw.g < 0.02) { base = ${vec3(inside.seat)} * (0.7 + 0.6 * cloud); within = 1.0; }
    else if (raw.r > 0.55 && raw.g < 0.12 && raw.b < 0.02) lamp = 1.0;
    else if (raw.r > 0.9 && raw.g < 0.1) base = rest.y < 2.2 ? uInk[row + 1] : base;
    else if (raw.r > 0.9 && raw.b < 0.02) base = uInk[row + 2];
    else if (raw.r > 0.5 && raw.r < 0.54 && raw.b < 0.02) { base = ${vec3(inside.frame)}; plain = 0.0; within = abs(rest.x) < 0.985 ? 1.0 : 0.0; }
    else if (raw.r > 0.9 && raw.b < 0.5) { base = ${vec3(lens.amber)}; plain = 0.0; }
    else if (raw.r < 0.9) { base = raw * ${glsl(inside.dark[1])} + ${glsl(inside.dark[0])}; plain = 0.0; rough = 0.52; within = room ? 1.0 : 0.0; }
    if (plain > 0.5 && side < 0.5 && rest.z < -5.1 && abs(rest.x) < 0.76 && rest.y > 1.262 && rest.y < 1.462) { base = vec3(0.05); plain = 0.0; rough = 0.6; }
  } else {
    cargo = uRig.x < 0.5 && rest.z < ${glsl(box.z)} && rest.y > ${glsl(box.y)} ? 1.0 : 0.0;
    if (cargo > 0.5) base = known ? uInk[row] : ${vec3(box.plain)};
    cloth = cargo * mod(vRig.x, 2.0) * (1.0 - top) * (side > 0.5 || way.z > 0.0 ? 1.0 : 0.0);
    rough = mix(mix(rough, ${glsl(paint.box)}, cargo), ${glsl(canvas.rough)}, cloth);
    shade = mix(shade, 1.0, cloth * ${glsl(canvas.seams)});
  }
  float bleach = plain * (${glsl(paint.bleach)} + ${glsl(paint.bleachTop)} * top) * (0.5 + cloud);
  base *= mix(1.0, ${glsl(paint.pale[2])}, smoothstep(${glsl(paint.pale[0])}, ${glsl(paint.pale[1])}, dot(base, vec3(0.2126, 0.7152, 0.0722))));
  base = mix(base, vec3(dot(base, vec3(0.2126, 0.7152, 0.0722)) * ${glsl(paint.chalk)} + 0.018), bleach) * (1.0 + ${glsl(paint.uneven)} * (cloud - 0.5) * plain);
  int found = -1;
  vec2 at = vec2(0.0);
  if (known && top < 0.5 && within < 0.5) for (int i = 0; i < ${MOST_MARKS}; i++) {
    vec2 here = vec2((along - uMark[i].x) * uMark[i].z, (uMark[i].y - rest.y) * uMark[i].w) + 0.5;
    if (abs(uMarkHow[i].x - face) < 0.5 && min(min(here.x, here.y), min(1.0 - here.x, 1.0 - here.y)) > 0.0) { found = i; at = here; }
  }
  if (found >= 0) {
    vec4 cell = uMarkCell[found], how = uMarkHow[found];
    vec2 shift = how.y > 0.0 ? vec2(mod(company, 2.0) * how.y, floor(company * 0.5 + 0.01) * how.z) : vec2(0.0, company * how.z);
    vec2 acrossStep = vec2(alongStep.x * uMark[found].z, -riseStep.x * uMark[found].w), downStep = vec2(alongStep.y * uMark[found].z, -riseStep.y * uMark[found].w);
    vec2 drawn = textureGrad(tLetters, cell.xy + shift + at * cell.zw, acrossStep * cell.zw, downStep * cell.zw).rg;
    vec2 wide = max(abs(acrossStep) + abs(downStep), vec2(0.0001)), brim = clamp(min(at, 1.0 - at) / wide, 0.0, 1.0);
    float worn = mix(${glsl(ink.least)}, ${glsl(ink.most)}, smoothstep(0.25, 0.7, broad.g * 0.6 + fine.g * 0.4)) * (1.0 - ${glsl(ink.chip)} * smoothstep(${range(ink.chipped)}, fine.r));
    if (how.w > 3.5) { base = mix(base, uInk[row + 3], brim.x * brim.y); one = uInk[row + 4]; two = uInk[row + 5]; }
    else if (how.w > 2.5) { base = mix(base, ${vec3(ink.black)}, 1.0 - smoothstep(0.45, 0.47 + wide.x, length(at - 0.5))); one = ${vec3(ink.white)}; two = ${vec3(ink.red)}; worn = 0.92; }
    else if (how.w > 1.5) { one = two = ${vec3(ink.amber)}; worn = 1.0; totalEmissiveRadiance += ${vec3(ink.amber)} * drawn.r * mix(${glsl(ink.amberDay)}, ${glsl(ink.amberNight)}, uRig.y) * uRig.z; }
    else if (how.w > 0.5 && (bus || dot(base, vec3(0.2126, 0.7152, 0.0722)) < ${glsl(ink.light)})) one = two = ${vec3(ink.cream)};
    base = mix(mix(base, one, drawn.r * worn), two, drawn.g * worn);
  }
  float low = rigLow(rest, broad.r), hollow = clamp((1.0 - shade) * ${glsl(gap.strength)}, 0.0, 1.0) * (1.0 - within);
  float runs = smoothstep(0.42, 0.85, broad.g) * (0.35 + 0.65 * fine.g) * (1.0 - top) * mix(${glsl(streaks.cab)}, ${glsl(streaks.box)} * (${glsl(streaks.least)} + exp(min((rest.y - ${glsl(streaks.from)}) * ${glsl(streaks.fall)}, 0.0))), cargo) * (${glsl(dirt.filth[0])} + ${glsl(dirt.filth[1])} * fract(vRig.y));
  float well = rigWell(rest, way) * (1.0 - within), upper = smoothstep(${range(roof.edge)}, way.y);
  float soil = rigDirt(rest, face, side, top, cloud, broad.g, low) * (1.0 - within) * (1.0 - 0.6 * lamp) * (1.0 - 0.9 * well);
  soil = min(soil + cargo * (1.0 - upper) * (1.0 - smoothstep(${range(dirt.foot.slice(0, 2))}, rest.y + (cloud - 0.5) * 0.7)) * ${glsl(dirt.foot[2])} * (0.4 + 0.9 * broad.g), ${glsl(dirt.most)});
  base *= mix(1.0, ${glsl(roof.dull)}, upper * plain);
  if (lamp > 0.5) {
    float ribs = cos(rest.x * ${glsl(Math.PI * 2 / lens.ribs)}) * (1.0 - smoothstep(0.2, 0.45, (abs(alongStep.x) + abs(alongStep.y)) / ${glsl(lens.ribs)}));
    bool ahead = rest.z > 0.0;
    base = (ahead ? ${vec3(lens.amber)} : ${vec3(lens.rear)}) * (0.8 + 0.3 * ribs);
    rough = ${glsl(lens.rough)};
    totalEmissiveRadiance += (ahead ? ${vec3(lens.side)} * uRig.y : ${vec3(lens.red)} * (mix(${glsl(lens.dayGlow)}, ${glsl(lens.nightGlow)}, uRig.y) + vRig.z * ${glsl(lens.brake)})) * (0.75 + 0.25 * ribs) * uRig.z;
  }
  base *= mix(vec3(1.0), ${vec3(streaks.tint)}, runs * (1.0 - within));
  base *= mix(vec3(1.0), ${vec3(gap.tint)}, hollow);
  base = mix(base, ${vec3(RIG_SKIN.rust)}, smoothstep(0.78, 0.9, fine.r) * smoothstep(0.25, 0.7, hollow + low * 0.5) * 0.6 * plain * (1.0 - lamp));
  base = mix(base, ${vec3(dirt.colour)}, soil);
  rough = mix(rough + ${glsl(paint.cloudy)} * cloud + bleach * 0.5, ${glsl(dirt.rough)}, clamp(soil * 1.25 + runs * 0.4 + hollow * 0.3, 0.0, 1.0));
  rough = mix(mix(rough, max(rough, ${glsl(roof.rough)}), upper * plain), 0.95, well);
  base *= mix(1.0, ${glsl(arch.tone)}, well);
  if (within < 0.5 && rigPlate(base, rest, face, alongStep, riseStep)) { rough = 0.42; soil = 0.0; base = mix(base, ${vec3(dirt.colour)}, 0.12 + 0.25 * cloud); }
  if (cloth > 0.5) {
    float soft = max(length(alongStep) + length(riseStep), 0.0005), hem = 1.0 - smoothstep(${glsl(canvas.line)}, ${glsl(canvas.line)} + soft, abs(rest.y - ${glsl(canvas.hem)}));
    float hole = 1.0 - smoothstep(${glsl(canvas.eyelet)} - soft, ${glsl(canvas.eyelet)} + soft, length(vec2((fract(along / ${glsl(canvas.every)}) - 0.5) * ${glsl(canvas.every)}, rest.y - ${glsl(canvas.eyelets)})));
    base *= 1.0 - ${glsl(canvas.dark)} * clamp(hem * 0.5 + hole, 0.0, 1.0) * clamp(${glsl(canvas.eyelet)} / soft, 0.0, 1.0);
  }
  vec3 leftWay = cross(vRigUp, vRigAhead), alongWay = side > 0.5 ? vRigAhead : leftWay;
  vec2 slope = (broad.ba - 0.502) * ${glsl(paint.wave)} * (1.0 + cargo + cloth * ${glsl(canvas.crease)});
  slope.x += cargo * side * (fract((rest.z + ${glsl(box.first)}) / ${glsl(box.panel)}) - 0.5) * mix(${glsl(box.bulge)}, ${glsl(canvas.bulge)}, cloth);
  normal = normalize(normal + alongWay * slope.x + (top > 0.5 ? leftWay : vRigUp) * slope.y);
  if (bus) totalEmissiveRadiance += (base + 0.02) * ${vec3(inside.lit)} * within * uRig.y * uRig.z * mix(0.45, 1.0, smoothstep(0.7, 2.1, rest.y));
  rigShade = mix(shade, 1.0, within);
  rigRoom = mix(rigGround(rest, under) * mix(1.0, ${glsl(arch.room)}, well), ${glsl(inside.room)}, within);
  rigMatt = 1.0 - 0.75 * max(well, soil);
  rigSky = 1.0 - within;
  diffuseColor.rgb = base;
  roughnessFactor = clamp(rough, 0.12, 1.0);
  metalnessFactor = 0.0;
}`;

const FITTED_DECLARE = `
uniform float uRole;
uniform vec4 uLampAt[2];${PLATE_GLSL}`;

const FITTED = `
{
  vec3 raw = vColor.rgb, way = normalize(vRigWay) * faceDirection, rest = vRigRest, base = diffuseColor.rgb;
  float side = step(0.5, abs(way.x) / max(abs(way.x) + abs(way.z), 0.001)), top = smoothstep(0.7, 0.95, way.y), under = smoothstep(0.3, 0.9, -way.y), face = side > 0.5 ? (way.x > 0.0 ? 0.0 : 1.0) : (way.z > 0.0 ? 2.0 : 3.0);
  vec2 acrossStep = vec2(dFdx(rest.x), dFdy(rest.x)), riseStep = vec2(dFdx(rest.y), dFdy(rest.y));
  vec4 broad = texture2D(tGrime, (top > 0.5 ? rest.zx : vec2(side > 0.5 ? rest.z : rest.x, rest.y)) * ${glsl(grime.fine)} + fract(vRig.y));
  float hollow = 1.0, tone = dot(base, vec3(0.2126, 0.7152, 0.0722)), soil = rigDirt(rest, face, side, top, broad.r, 0.5, rigLow(rest, broad.r));
  #ifdef USE_ROUGHNESSMAP
    hollow = texelRoughness.r;
  #endif
  rigRoom = rigGround(rest, under);
  if (uRole < ${glsl(RIG_SKIN.roles.trim + 0.5)}) {
    float well = rigWell(rest, way), upper = smoothstep(${range(roof.edge)}, way.y), chassis = uRig.x < 0.5 ? (1.0 - smoothstep(${range(below.high)}, rest.y)) * (1.0 - smoothstep(${range(below.wide)}, abs(rest.x))) * (1.0 - smoothstep(${range(below.front)}, rest.z)) : 0.0;
    soil *= 1.0 - 0.9 * well;
    metalnessFactor *= ${glsl(plastic.metal)} * smoothstep(${range(plastic.bare)}, tone) * (1.0 - min(soil * ${glsl(plastic.dull)}, 1.0));
    base = mix(base + ${glsl(plastic.lift)}, ${vec3(plastic.dirt)}, soil * ${glsl(plastic.dust)});
    roughnessFactor = mix(mix(clamp(roughnessFactor, 0.3, 0.92), ${glsl(dirt.rough)}, soil), 0.95, well);
    base *= mix(1.0, ${glsl(arch.tone)}, well);
    base = mix(base, ${vec3(dirt.colour)}, ${glsl(roof.dust)} * upper);
    roughnessFactor = mix(roughnessFactor, max(roughnessFactor, ${glsl(roof.rough)}), upper);
    metalnessFactor *= (1.0 - well) * (1.0 - ${glsl(roof.metal)} * upper);
    rigRoom *= mix(1.0, ${glsl(arch.room)}, well) * mix(1.0, ${glsl(below.room)}, chassis);
    rigMatt = 1.0 - 0.75 * max(well, soil);
    if (rigPlate(base, rest, face, acrossStep, riseStep)) { rigMatt = 1.0; roughnessFactor = 0.42; metalnessFactor = 0.0; hollow = 1.0; base = mix(base, ${vec3(dirt.colour)}, 0.1 + 0.25 * broad.r); }
  } else if (uRole < ${glsl(RIG_SKIN.roles.tyre + 0.5)}) {
    rigWheel(rest, way, broad, base, roughnessFactor, metalnessFactor, normal);
    hollow = rigShade;
  } else if (uRole < ${glsl(RIG_SKIN.roles.inside + 0.5)}) {
    base = base * ${glsl(inside.brighter)} + 0.01;
    metalnessFactor = 0.0;
    roughnessFactor = 0.85;
    rigRoom = ${glsl(inside.room)};
    rigSky = 0.0;
    if (uRig.x > 1.5) totalEmissiveRadiance += base * ${vec3(inside.lit)} * uRig.y * uRig.z;
  } else if (uRole < ${glsl(RIG_SKIN.roles.lamp + 0.5)}) {
    vec4 at = rest.z > 0.0 ? uLampAt[0] : uLampAt[1];
    vec2 off = clamp(vec2(abs(rest.x) - at.x, rest.y - at.y) / at.zw, -1.0, 1.0);
    vec3 leftWay = cross(vRigUp, vRigAhead);
    normal = normalize(normal - (leftWay * off.x * sign(rest.x) + vRigUp * off.y) * ${glsl(lens.bowl)});
    float red = smoothstep(0.02, 0.2, base.r - max(base.g, base.b)), clear = 1.0 - smoothstep(0.02, 0.12, max(base.r, max(base.g, base.b)) - min(base.r, min(base.g, base.b)));
    totalEmissiveRadiance = base * (mix(${glsl(lens.dayGlow)}, 0.68, uRig.y) + (rest.z < 0.0 ? red * vRig.z * ${glsl(lens.brake)} : 0.0)) * uRig.z;
    metalnessFactor = clear * 0.75;
    base = mix(base, base * 1.1 + 0.02, clear);
    roughnessFactor = mix(0.2, 0.3, clear);
    base = mix(base, ${vec3(dirt.colour)}, soil * 0.5);
  } else {
    bool chrome = raw.r > 0.15 && raw.b > raw.r + 0.002, bulb = raw.r > 1.05 && raw.b > 0.5, amber = raw.r > 1.05 && raw.b < 0.5;
    base = amber ? ${vec3(ink.amber)} : bulb ? vec3(0.62) : raw.r > 0.7 && raw.b < raw.r ? vec3(0.46, 0.455, 0.43) : raw;
    metalnessFactor = chrome ? 0.9 : 0.0;
    roughnessFactor = chrome ? 0.24 : raw.r < 0.03 ? 0.62 : 0.4;
    if (amber) totalEmissiveRadiance += ${vec3(ink.amber)} * mix(${glsl(ink.amberDay)}, ${glsl(ink.amberNight)}, uRig.y) * uRig.z;
    if (bulb) totalEmissiveRadiance += vec3(1.0, 0.93, 0.8) * mix(${glsl(lens.dayGlow)}, 1.2, uRig.y) * uRig.z;
    if (raw.r < 0.05) base += ${glsl(plastic.lift)};
    base = mix(base, ${vec3(plastic.dirt)}, soil * (chrome ? 0.3 : rest.y > ${glsl(plastic.board[0])} ? ${glsl(plastic.board[1])} : ${glsl(plastic.board[2])}));
    roughnessFactor = mix(roughnessFactor, ${glsl(dirt.rough)}, soil * 0.6);
  }
  rigShade = hollow;
  diffuseColor.rgb = base;
}`;

const GLASS_DECLARE = `
uniform vec4 uScreen;`;

const GLAZED = `
{
  vec3 way = normalize(vRigWay), rest = vRigRest;
  bool bus = uRig.x > 1.5, cover = rest.y < uScreen.x;
  float side = step(0.5, abs(way.x) / max(abs(way.x) + abs(way.z), 0.001)), face = side > 0.5 ? (way.x > 0.0 ? 0.0 : 1.0) : (way.z > 0.0 ? 2.0 : 3.0), along = side > 0.5 ? rest.z : rest.x;
  vec4 broad = texture2D(tGrime, vec2(along, rest.y) * ${glsl(grime.fine)} + fract(vRig.y) * 2.3);
  float share = clamp((rest.y - uScreen.y) / max(uScreen.z - uScreen.y, 0.01), 0.0, 1.0), film = ${glsl(glass.dust)} * (0.35 + 0.9 * broad.r) * (0.5 + 0.7 * (1.0 - share));
  if (face > 1.5 && face < 2.5) {
    vec2 left = vec2(rest.x - uScreen.w * 0.42, rest.y - uScreen.y + 0.02), right = vec2(rest.x + uScreen.w * 0.42, rest.y - uScreen.y + 0.02);
    float reach = (uScreen.z - uScreen.y) * 0.86, swept = max(1.0 - smoothstep(reach - 0.012, reach + 0.012, length(left)), 1.0 - smoothstep(reach - 0.012, reach + 0.012, length(right)));
    film *= mix(1.0, 0.16, swept);
  }
  float cloak = bus ? ${glsl(glass.bus)} : mix(${glsl(glass.cover)}, ${glsl(glass.shut)}, max(smoothstep(${range(glass.away)}, length(vViewPosition)), 1.0 - uRig.z));
  diffuseColor = cover ? vec4(vec3(0.3), ${glsl(glass.lens)}) : vec4(mix(${vec3(glass.tint)}, ${vec3(dirt.colour)}, film), cloak + (1.0 - cloak) * film * 0.6);
  roughnessFactor = ${glsl(glass.rough)} + 0.25 * film;
  metalnessFactor = 0.0;
  vec2 slope = (broad.ba - 0.502) * 0.012;
  normal = normalize(normal + (side > 0.5 ? vRigAhead : cross(vRigUp, vRigAhead)) * slope.x + vRigUp * slope.y);
}`;

const DECLARES: Readonly<Record<RigCoat, string>> = { paint: PAINT_DECLARE, fitted: FITTED_DECLARE, glass: GLASS_DECLARE };
const SURFACES: Readonly<Record<RigCoat, string>> = { paint: PAINTED, fitted: FITTED, glass: GLAZED };

const SHADED = `#include <lights_fragment_maps>
${carShade('(vec4(vRigAhead, 0.0) * viewMatrix).xyz', 'uRig.y', CAR_SHADE.above.rig)}
${TRAFFIC_MIRROR}
#if defined( RE_IndirectDiffuse )
  irradiance *= rigRoom * mix(1.0, rigShade, ${glsl(room.shade)});
  iblIrradiance *= rigRoom * mix(1.0, rigShade, ${glsl(room.shade)});
#endif
#if defined( RE_IndirectSpecular )
  radiance *= rigSky * landMirror(reflect(-geometryViewDir, geometryNormal), material.roughness) * clamp(pow(max(max(dot(geometryNormal, geometryViewDir), 0.0) + rigShade, 0.0), exp2(-16.0 * material.roughness - 1.0)) - 1.0 + rigShade, 0.0, 1.0);
#endif`;

const SOFTENED = `#include <lights_fragment_end>
reflectedLight.directSpecular *= rigMatt;
reflectedLight.directSpecular /= 1.0 + dot(reflectedLight.directSpecular, vec3(0.2126, 0.7152, 0.0722)) / ${glsl(RIG_SKIN.sparkle)};`;

const PANE = `float rigMirror = ${glsl(glass.mirror)} + ${glsl(1 - glass.mirror)} * pow(max(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 0.0), 5.0), rigCover = clamp(diffuseColor.a + (1.0 - diffuseColor.a) * rigMirror, ${glsl(glass.least)}, 1.0);
outgoingLight = (totalDiffuse * diffuseColor.a + totalSpecular * mix(${range(glass.gain)}, uRig.y)) / rigCover;
diffuseColor.a = rigCover;
#include <opaque_fragment>`;

function swap(source: string, target: string, next: string): string {
  if (!source.includes(target)) throw new Error(`the shader of a big vehicle has no ${target}`);
  return source.replace(target, () => next);
}

export function rigVertex(source: string, coat: RigCoat): string {
  const declared = swap(source, '#include <common>', `#include <common>\n${vertexDeclare(coat)}`);
  return swap(swap(declared, '#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERTEX_NORMAL}`), '#include <begin_vertex>', `#include <begin_vertex>\n${vertexPlace(coat)}`);
}

export function rigFragment(source: string, coat: RigCoat): string {
  let next = swap(source, '#include <common>', `#include <common>\n${FRAGMENT_DECLARE}\n${DECLARES[coat]}`);
  next = swap(next, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${SURFACES[coat]}`);
  next = swap(swap(next, '#include <lights_fragment_maps>', SHADED), '#include <lights_fragment_end>', SOFTENED);
  return coat === 'glass' ? swap(next, '#include <opaque_fragment>', PANE) : next;
}

export function dressRig<T extends THREE.MeshStandardMaterial>(material: T, coat: RigCoat, uniforms: RigUniforms, role: RigRole = 'trim'): T {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    Object.assign(shader.uniforms, uniforms, { uRole: { value: RIG_SKIN.roles[role] } });
    shader.vertexShader = rigVertex(shader.vertexShader, coat);
    shader.fragmentShader = rigFragment(shader.fragmentShader, coat);
  };
  material.customProgramCacheKey = () => `${key()}|rig-${coat}`;
  return material;
}

let blank: THREE.DataTexture | null = null;

function whiteDot(): THREE.DataTexture {
  if (blank) return blank;
  blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blank.colorSpace = THREE.SRGBColorSpace;
  blank.needsUpdate = true;
  return blank;
}

let plainFinish: THREE.DataTexture | null = null;

function plainDot(): THREE.DataTexture {
  if (plainFinish) return plainFinish;
  plainFinish = new THREE.DataTexture(new Uint8Array([255, 180, 0, 255]), 1, 1);
  plainFinish.needsUpdate = true;
  return plainFinish;
}

export function rigMaterial(coat: RigCoat, name: string, from?: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  switch (coat) {
    case 'paint': return new THREE.MeshStandardMaterial({ name, vertexColors: true, side: THREE.DoubleSide });
    case 'glass': return new THREE.MeshStandardMaterial({ name, transparent: true, depthWrite: false });
    case 'fitted': {
      const finish = from?.roughnessMap ?? plainDot();
      return new THREE.MeshStandardMaterial({ name, vertexColors: true, side: THREE.DoubleSide, map: from?.map ?? whiteDot(), roughnessMap: finish, metalnessMap: finish, metalness: 1, roughness: 1 });
    }
  }
}
