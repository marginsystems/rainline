import * as THREE from 'three';
import { CAR_SHADE_DECLARE, carShade, TRAFFIC_MIRROR } from './car-shade.ts';
import { LAND_MIRROR_GLSL } from './land-mirror.ts';
import { grimeTexture } from './rig-grime.ts';
import { PLATES, sharedPlates } from './traffic-plates.ts';

export const STREET_CAR = {
  parts: ['Body', 'Trim', 'Glass', 'Far'],
  kinds: { tail: 1, brake: 2, day: 3, turn: 4, plate: 5, front: 6, rear: 7, frontTyre: 8, rearTyre: 9, paint: 10 },
  paint: { metalness: 0.11, roughness: 0.48, coat: 1, coatRoughness: 0.1, under: 0.3, wave: 0.02, uneven: 0.2, chalk: [0.2, 0.55], hazy: [0.05, 0.3] },
  glass: { roughness: 0.07, least: 0.02, film: 0.2, cover: 0.45 },
  grime: { broad: 0.47, fine: 2.1 },
  shade: { low: 0.45, from: 0.08, to: 1.2 },
  flake: { size: 0.0012, tilt: 0.34, pixels: 1.6, fade: 0.8 },
  dirt: { colour: [0.15, 0.139, 0.121], sill: [0.12, 0.56], sillMost: 0.62, arch: [0.52, 0.32], archMost: 0.58, tail: [1.6, 2.25], tailHigh: [0.34, 0.9], tailMost: 0.48, film: 0.02, most: 0.7, roughness: 0.86, filth: [0.5, 0.7], even: 0.28, cloudy: 0.85, runs: 0.28 },
  plate: { ground: [0.8, 0.8, 0.77], ink: [0.012, 0.012, 0.014], raised: 0.5 },
  tread: { ribs: 0.036, rib: 0.0032, blocks: 58, block: 0.12, depth: 0.55, side: 0.084, ring: 0.0016, dust: 0.11 },
  glow: { tailDay: 0.08, tailNight: 1.7, brake: 4.2, day: 0.14, dayNight: 1.7, turn: 2.6 },
  lamp: { lens: [0.06, 0.4], near: [0.012, 0.04], bowl: 0.06, shut: 0.3, guide: 0.3, clear: 0.1, radius: 0.013, apart: 0.069, core: [0.95, 0.99], colour: [1, 0.93, 0.82], day: 0.12, dusk: 3.2 },
  wheel: {
    steps: 32, face: 0.875, cap: 0.092, hub: 0.155, disc: [0.2, 0.44], lip: 0.632, cover: 0.124, arms: 5, pair: 0.22, curl: 0.35, gap: [0.672, 0.74], shut: 0.22, soft: 0.008, blend: [0.04, 0.12],
    tones: { bright: [0.56, 0.553, 0.535], disc: [0.07, 0.068, 0.065], gloom: [0.012, 0.012, 0.012], hub: [0.055, 0.055, 0.057], cap: [0.011, 0.011, 0.012] },
    back: { at: 0.803, near: 0.012, from: 0.55, grow: 1.05, look: [0.8, 0], like: 0.04, under: 0.011, reach: 1.165, closing: [0.85, 1] }, rough: 0.38, room: 0.66, thin: 0.62, dish: 0.3, sheen: [0.6, 1.5], sharp: 3, toward: [0.94, 0.34],
  },
  axles: [0.33, 1.3, -1.3],
  sparkle: 2.4,
  reflection: 0.8,
} as const;

export type StreetPart = (typeof STREET_CAR.parts)[number];

export interface StreetUniforms {
  readonly tPlates: THREE.IUniform<THREE.Texture>;
  readonly tGrime: THREE.IUniform<THREE.Texture>;
  readonly uStreet: THREE.IUniform<THREE.Vector4>;
  readonly uAxles: THREE.IUniform<THREE.Vector3>;
  readonly uOneCar: THREE.IUniform<THREE.Vector4>;
}

export interface StreetCar {
  readonly parts: ReadonlyMap<StreetPart, THREE.BufferGeometry>;
  readonly axles: THREE.Vector3;
  readonly bounds: THREE.Box3;
}

type Line = readonly [inner: THREE.Vector2, outer: THREE.Vector2];

export function lensLine(trim: THREE.BufferGeometry | undefined): Line | null {
  const place = trim?.getAttribute('position'), look = trim?.getAttribute('_look'), { lens: [rough, metal], near } = STREET_CAR.lamp, spots: THREE.Vector2[] = [];
  if (!place || !look) return null;
  for (let i = 0; i < place.count; i++) if (place.getX(i) > 0 && Math.abs(look.getX(i) - rough) < near[0] && Math.abs(look.getY(i) - metal) < near[1]) spots.push(new THREE.Vector2(place.getX(i), place.getY(i)));
  if (spots.length === 0) return null;
  const from = spots.reduce((least, { x }) => Math.min(least, x), Infinity), to = spots.reduce((most, { x }) => Math.max(most, x), -Infinity), third = (to - from) / 3;
  const middle = (held: readonly THREE.Vector2[]): THREE.Vector2 => held.reduce((sum, spot) => sum.add(spot), new THREE.Vector2()).divideScalar(Math.max(held.length, 1));
  return [middle(spots.filter(({ x }) => x < from + third)), middle(spots.filter(({ x }) => x > to - third))];
}

export function markLamps(far: THREE.BufferGeometry | undefined, line: Line | null): void {
  const place = far?.getAttribute('position'), look = far?.getAttribute('_look'), before = far?.getAttribute('uv');
  if (!far || !place || !look) return;
  const uv = new Float32Array(place.count * 2), inner = line?.[0] ?? new THREE.Vector2(), way = line ? line[1].clone().sub(inner) : new THREE.Vector2(1, 0), long = Math.max(way.length(), 1e-4), at = new THREE.Vector2();
  for (let i = 0; i < place.count; i++) {
    const lamp = Math.round(look.getW(i) * 255) === STREET_CAR.kinds.day;
    at.set(Math.abs(place.getX(i)), place.getY(i)).sub(inner);
    if (lamp) uv.set(line ? [at.dot(way) / long / long * 2, at.cross(way) / long] : [0, 1], i * 2);
    else if (before) uv.set([before.getX(i), before.getY(i)], i * 2);
  }
  far.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function closeRims(trim: THREE.BufferGeometry | undefined, axles: THREE.Vector3): void {
  const place = trim?.getAttribute('position'), look = trim?.getAttribute('_look'), before = trim?.getAttribute('uv'), { kinds, wheel: { back } } = STREET_CAR;
  if (!trim || !place || !look) return;
  const uv = new Float32Array(place.count * 2), plates: number[] = [];
  let face = 0;
  for (let i = 0; i < place.count; i++) {
    const kind = Math.round(look.getW(i) * 255), rim = kind === kinds.front || kind === kinds.rear;
    if (before) uv.set([before.getX(i), before.getY(i)], i * 2);
    if (!rim) continue;
    uv.set([place.getX(i), 1], i * 2);
    face = Math.max(face, Math.abs(place.getX(i)));
    if (Math.abs(look.getX(i) - back.look[0]) < back.like && Math.abs(look.getY(i) - back.look[1]) < back.like) plates.push(i);
  }
  for (const i of plates) {
    const along = Math.round(look.getW(i) * 255) === kinds.front ? axles.y : axles.z;
    uv[i * 2 + 1] = back.grow / back.reach;
    place.setXYZ(i, Math.sign(place.getX(i)) * (face - back.under), axles.x + (place.getY(i) - axles.x) * back.reach, along + (place.getZ(i) - along) * back.reach);
  }
  trim.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function streetUniforms(axles: THREE.Vector3, running: boolean, plate = 0): StreetUniforms {
  return { tPlates: { value: sharedPlates() }, tGrime: { value: grimeTexture() }, uStreet: { value: new THREE.Vector4(0, 0, running ? 1 : 0, 0) }, uAxles: { value: axles }, uOneCar: { value: new THREE.Vector4(plate, 0, 0, 0) } };
}

const isPart = (name: string): name is StreetPart => (STREET_CAR.parts as readonly string[]).includes(name);

export function openStreetCar(scene: THREE.Object3D): StreetCar | null {
  const parts = new Map<StreetPart, THREE.BufferGeometry>(), bounds = new THREE.Box3();
  scene.updateMatrixWorld(true);
  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !isPart(child.name) || !child.geometry.hasAttribute('_look')) return;
    const geometry: THREE.BufferGeometry = child.geometry.clone().applyMatrix4(child.matrixWorld);
    geometry.computeBoundingBox();
    if (child.name !== 'Far' && geometry.boundingBox) bounds.union(geometry.boundingBox);
    parts.set(child.name, geometry);
  });
  markLamps(parts.get('Far'), lensLine(parts.get('Trim')));
  return parts.size === STREET_CAR.parts.length ? { parts, axles: axlesOf(parts.get('Trim')), bounds } : null;
}

export function axlesOf(trim: THREE.BufferGeometry | undefined): THREE.Vector3 {
  const place = trim?.getAttribute('position'), look = trim?.getAttribute('_look'), { frontTyre, rearTyre } = STREET_CAR.kinds, ends = new Map<number, number[]>([[frontTyre, [Infinity, -Infinity, 0]], [rearTyre, [Infinity, -Infinity, 0]]]);
  if (!place || !look) return new THREE.Vector3(...STREET_CAR.axles);
  for (let i = 0; i < place.count; i++) {
    const end = ends.get(Math.round(look.getW(i) * 255));
    if (!end) continue;
    end[0] = Math.min(end[0] ?? 0, place.getZ(i));
    end[1] = Math.max(end[1] ?? 0, place.getZ(i));
    end[2] = Math.max(end[2] ?? 0, place.getY(i));
  }
  const middle = (kind: number): number => ((ends.get(kind)?.[0] ?? 0) + (ends.get(kind)?.[1] ?? 0)) / 2;
  return new THREE.Vector3((ends.get(rearTyre)?.[2] ?? 0) / 2, middle(frontTyre), middle(rearTyre));
}

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const vec3 = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;
const range = (value: readonly number[]): string => value.map(glsl).join(', ');

const VARYINGS = `
varying vec4 vLook;
varying vec3 vRest;
varying vec2 vStreetUv;
flat varying float vKind;
flat varying vec4 vCar;
flat varying vec3 vAcross;
flat varying vec3 vEye;`;

const VERTEX_DECLARE = `
attribute vec4 _look;
#if defined( USE_INSTANCING ) && !defined( STREET_ALIKE )
  attribute vec4 aCar;
#endif
uniform vec3 uAxles;
uniform vec4 uStreet;
uniform vec4 uOneCar;${VARYINGS}
vec2 rolled(vec2 way, float turn){ return vec2(way.x * cos(turn) - way.y * sin(turn), way.x * sin(turn) + way.y * cos(turn)); }`;

const VERTEX_NORMAL = `
vLook = _look;
vKind = floor(_look.w * 255.0 + 0.5);
#if defined( USE_INSTANCING ) && !defined( STREET_ALIKE )
  vCar = aCar;
#else
  vCar = uOneCar;
#endif
#ifdef USE_INSTANCING
  vAcross = normalize((viewMatrix * vec4(instanceMatrix[0].xyz, 0.0)).xyz);
  vEye = (cameraPosition - instanceMatrix[3].xyz) * mat3(instanceMatrix);
#else
  vAcross = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  vEye = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix);
#endif
bool streetWheel = vKind > ${glsl(STREET_CAR.kinds.front - 0.5)} && vKind < ${glsl(STREET_CAR.kinds.rearTyre + 0.5)};
if (streetWheel) objectNormal.yz = rolled(objectNormal.yz, vCar.w);`;

const RIM_PLACE = `
  if (vKind < ${glsl(STREET_CAR.kinds.rear + 0.5)}) {
    if (uStreet.z > 0.5) {
      float rimClosed = smoothstep(${range(STREET_CAR.wheel.back.closing)}, min(floor(vCar.w * ${glsl(1 / Math.PI / 2)}) / ${glsl(STREET_CAR.wheel.steps)}, 1.0));
      vRest = vec3(mix(uv.x, position.x, rimClosed), streetHub + (position.yz - streetHub) * mix(uv.y, 1.0, rimClosed));
      transformed.x = vRest.x;
    } else if (abs(abs(position.x) - ${glsl(STREET_CAR.wheel.back.at)}) < ${glsl(STREET_CAR.wheel.back.near)} && distance(position.yz, streetHub) > ${glsl(STREET_CAR.wheel.back.from)} * uAxles.x) vRest.yz = streetHub + (position.yz - streetHub) * ${glsl(STREET_CAR.wheel.back.grow)};
  }`;

const vertexPlace = (part: StreetPart): string => `
vRest = position;
vStreetUv = uv;
if (streetWheel) {
  vec2 streetHub = vec2(uAxles.x, mod(vKind, 2.0) < 0.5 ? uAxles.y : uAxles.z);${part === 'Trim' ? RIM_PLACE : ''}
  transformed.yz = rolled(vRest.yz - streetHub, vCar.w) + streetHub;
}
#if defined( USE_COLOR_ALPHA ) && defined( USE_INSTANCING_COLOR )
  if (abs(vKind - ${glsl(STREET_CAR.kinds.paint)}) > 0.5) vColor = color;
#endif`;

const { flake, dirt, paint, plate, tread, glow, kinds, shade, wheel, lamp } = STREET_CAR;

const FRAGMENT_DECLARE = `${VARYINGS}${CAR_SHADE_DECLARE}
uniform sampler2D tPlates;
uniform sampler2D tGrime;
uniform vec4 uStreet;
uniform vec3 uAxles;
vec4 streetBroad = vec4(0.5);
vec4 streetFine = vec4(0.5);
${LAND_MIRROR_GLSL}
vec3 flakeHash(vec3 p){
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) - 0.5;
}
vec3 flakeTilt(vec3 p, float pixel){
  float level = max(log2(max(pixel * ${glsl(flake.pixels)} / ${glsl(flake.size)}, 1.0)), 0.0), low = floor(level), size = ${glsl(flake.size)} * exp2(low);
  vec3 near = flakeHash(floor(p / size) + 71.0), far = flakeHash(floor(p / (size * 2.0)) + 71.0);
  return mix(near, far, level - low) * ${glsl(flake.tilt)} * exp2(-level * ${glsl(flake.fade)});
}
vec2 streetRolled(vec2 way, float turn){ return vec2(way.x * cos(turn) - way.y * sin(turn), way.x * sin(turn) + way.y * cos(turn)); }
float streetArms(vec2 at, float q, float cover, float soft){
  float turn = fract(atan(at.y, at.x + 0.00001) * ${glsl(wheel.arms / Math.PI / 2)} + ${glsl(wheel.curl)} * q), bar = min(abs(turn - 0.5 + ${glsl(wheel.pair)}), abs(turn - 0.5 - ${glsl(wheel.pair)})), blur = 0.02 + soft * ${glsl(wheel.arms / Math.PI / 2)} / max(q, 0.1);
  return 1.0 - smoothstep(cover * 0.25 - blur, cover * 0.25 + blur, bar);
}
vec4 streetRing(float q, float arms, float soft){
  float metal = max(arms, smoothstep(${glsl(wheel.lip)} - soft, ${glsl(wheel.lip)} + soft, q)), cap = smoothstep(${glsl(wheel.cap)} - soft, ${glsl(wheel.cap)} + soft, q);
  vec3 tone = mix(mix(${vec3(wheel.tones.gloom)}, ${vec3(wheel.tones.disc)}, smoothstep(${glsl(wheel.disc[0])} - 0.02, ${glsl(wheel.disc[0])} + 0.02, q) * (1.0 - smoothstep(${glsl(wheel.disc[1])} - 0.02, ${glsl(wheel.disc[1])} + 0.02, q))), ${vec3(wheel.tones.bright)}, metal);
  tone = mix(${vec3(wheel.tones.hub)}, tone, smoothstep(${glsl(wheel.hub)} - soft, ${glsl(wheel.hub)} + soft, q));
  return vec4(mix(${vec3(wheel.tones.cap)}, tone, cap), cap);
}
void streetGrime(vec3 p){
  vec2 across = vec2(p.z + p.x, p.y) + fract(vCar.x * 0.37) * 3.0;
  streetBroad = texture2D(tGrime, across * ${glsl(STREET_CAR.grime.broad)});
  streetFine = texture2D(tGrime, across * ${glsl(STREET_CAR.grime.fine)});
}
float streetDirt(vec3 p){
  float cloud = streetBroad.r * 0.55 + streetFine.r * 0.45, high = p.y + (streetBroad.r - 0.5) * 0.4;
  vec2 reach = vec2(${range(dirt.arch)}), front = (vec2(p.z, p.y) - vec2(uAxles.y - 0.3, uAxles.x + 0.08)) / reach, rear = (vec2(p.z, p.y) - vec2(uAxles.z - 0.3, uAxles.x + 0.08)) / reach;
  float sill = 1.0 - smoothstep(${range(dirt.sill)}, high), arch = max(exp(-dot(front, front)), exp(-dot(rear, rear))), tail = smoothstep(${range(dirt.tail)}, -p.z) * (1.0 - smoothstep(${range(dirt.tailHigh)}, high));
  float filth = ${glsl(dirt.filth[0])} + ${glsl(dirt.filth[1])} * fract(vCar.x * 0.618 + 0.3);
  return clamp(filth * (sill * ${glsl(dirt.sillMost)} + arch * ${glsl(dirt.archMost)} + tail * ${glsl(dirt.tailMost)} + ${glsl(dirt.film)}) * (${glsl(dirt.even)} + ${glsl(dirt.cloudy)} * cloud + ${glsl(dirt.runs)} * streetBroad.g), 0.0, ${glsl(dirt.most)});
}`;

const PAINTED = `
  vec3 restAcross = dFdx(vRest), restDown = dFdy(vRest);
  normal = normalize(normal + flakeTilt(vRest, max(length(restAcross), length(restDown))));
  streetGrime(vRest);
  float streetDust = streetDirt(vRest);
  float streetFade = smoothstep(0.55, 0.95, dot(normal, viewMatrix[1].xyz)) * (${glsl(paint.chalk[0])} + ${glsl(paint.chalk[1])} * streetBroad.r) * fract(vCar.x * 0.753 + 0.1);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * 1.15 + 0.03), streetFade * 0.6) * (1.0 + ${glsl(paint.uneven)} * (streetBroad.r * 0.6 + streetFine.r * 0.4 - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(dirt.colour)}, streetDust);
  roughnessFactor = mix(${glsl(paint.roughness)}, ${glsl(dirt.roughness)}, streetDust);
  metalnessFactor = ${glsl(paint.metalness)} * (1.0 - streetDust);
  streetCoat = (1.0 - 0.85 * streetDust) * (1.0 - 0.5 * streetFade);
  streetHaze = ${glsl(paint.hazy[0])} * streetFine.r + ${glsl(paint.hazy[1])} * (streetDust + 0.6 * streetFade);
  streetSwell = (streetBroad.ba - 0.502) * ${glsl(paint.wave)};`;

const LAMP: Readonly<Record<'Trim' | 'Far', string>> = {
  Trim: `
  if (vKind < 0.5 && abs(vLook.x - ${glsl(lamp.lens[0])}) < ${glsl(lamp.near[0])} && abs(vLook.y - ${glsl(lamp.lens[1])}) < ${glsl(lamp.near[1])}) lampCore = smoothstep(${range(lamp.core)}, dot(normal, cross(vAcross, viewMatrix[1].xyz)));
  if (vKind == ${glsl(kinds.day)}) diffuseColor.rgb *= mix(${glsl(lamp.guide)}, 1.0, uStreet.x);`,
  Far: `
  if (vKind == ${glsl(kinds.day)}) {
    float lampSoft = max(restPixel, 0.005), lampAway = length(vec2((vStreetUv.x - clamp(floor(vStreetUv.x + 0.5), 0.0, 2.0)) * ${glsl(lamp.apart)}, vStreetUv.y));
    lampCore = exp(-lampAway * lampAway / (${glsl(lamp.radius ** 2)} + lampSoft * lampSoft)) * ${glsl(lamp.radius)} / max(${glsl(lamp.radius)}, lampSoft);
    diffuseColor.rgb *= mix(${glsl(lamp.bowl)}, 1.0, uStreet.x);
    streetAo *= mix(${glsl(lamp.shut)}, 1.0, uStreet.x);
  }`,
};

const RIM: Readonly<Record<'Trim' | 'Far', string>> = {
  Trim: `
    vec3 rimRay = vec3(vRest.x, rimAt + rimHub) - vEye;
    vec2 rimSeen = rimAt + rimRay.yz * (rimSide * ${glsl(wheel.face)} - vRest.x) / (abs(rimRay.x) < 0.05 ? 0.05 : rimRay.x);
    float rimOut = length(rimSeen) / rimWide, rimShare = rimSpun * step(${glsl(wheel.face)}, rimSide * vEye.x) * (vKind > ${glsl(kinds.rear + 0.5)} ? 1.0 - step(${glsl(wheel.gap[0] - 0.01)}, rimOut) : 1.0);
    vec4 rimTone = streetRing(rimOut, clamp(${glsl(wheel.cover)} / max(rimOut, 0.01), 0.0, 1.0) * ${glsl(wheel.thin)}, rimSoft);
    streetAo = mix(streetAo, ${glsl(wheel.room)}, rimShare);`,
  Far: `
    vec2 rimSeen = rimAt;
    float rimOut = length(rimSeen) / rimWide, rimCover = clamp(${glsl(wheel.cover)} / max(rimOut, 0.01), 0.0, 1.0), rimShare = vKind > ${glsl(kinds.rear + 0.5)} ? 0.0 : 1.0;
    vec4 rimTone = streetRing(rimOut, mix(streetArms(vRest.yz - rimHub, rimOut, rimCover, rimSoft), rimCover * ${glsl(wheel.thin)}, max(rimSpun, smoothstep(${range(wheel.blend)}, rimSoft))), rimSoft);
    streetAo = min(streetAo, mix(1.0, ${glsl(wheel.room)}, rimShare));`,
};

const fitted = (part: 'Trim' | 'Far'): string => `
  float lampCore = 0.0, restPixel = max(length(dFdx(vRest)), length(dFdy(vRest)));
  vec2 plateAcross = dFdx(vStreetUv), plateDown = dFdy(vStreetUv), rimHub = vec2(uAxles.x, mod(vKind, 2.0) < 0.5 ? uAxles.y : uAxles.z);
  float rimWide = max(uAxles.x, 0.01);${LAMP[part]}
  if (vKind == ${glsl(kinds.plate)}) {
    vec2 plateShare = vec2(${glsl(1 / PLATES.sheet.columns)}, ${glsl(1 / PLATES.sheet.rows)}), plateCell = vec2(mod(vCar.x, ${glsl(PLATES.sheet.columns)}), floor(vCar.x / ${glsl(PLATES.sheet.columns)} + 0.001));
    float ink = textureGrad(tPlates, (plateCell + clamp(vStreetUv, 0.002, 0.998)) * plateShare, plateAcross * plateShare, plateDown * plateShare).r;
    diffuseColor.rgb = mix(${vec3(plate.ground)}, ${vec3(plate.ink)}, ink);
  } else if (vKind > ${glsl(kinds.frontTyre - 0.5)} && vKind < ${glsl(kinds.rearTyre + 0.5)}) {
    float across = abs(vStreetUv.y), wide = max(abs(plateAcross.y) + abs(plateDown.y), 0.0002), turn = abs(fract(vStreetUv.x * ${glsl(tread.blocks)} + across * 9.0) - 0.5) * 2.0;
    float rib = 1.0 - smoothstep(${glsl(tread.rib)} - wide, ${glsl(tread.rib)} + wide, abs(across - ${glsl(tread.ribs)})) + 1.0 - smoothstep(${glsl(tread.rib)} - wide, ${glsl(tread.rib)} + wide, across);
    float block = (1.0 - smoothstep(${glsl(tread.block)}, ${glsl(tread.block)} + 0.12, turn)) * smoothstep(${glsl(tread.ribs)}, ${glsl(tread.ribs)} + 0.006, across) * (1.0 - smoothstep(0.002, 0.012, wide));
    diffuseColor.rgb *= 1.0 - ${glsl(tread.depth)} * clamp(rib + block, 0.0, 1.0) * (1.0 - step(${glsl(tread.side)}, across));
    diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(dirt.colour)}, ${glsl(tread.dust)} * smoothstep(0.02, ${glsl(tread.side)}, across)) * mix(${glsl(wheel.shut)}, 1.0, smoothstep(${range(wheel.gap)}, length(vRest.yz - rimHub) / rimWide));
  }
  if (vKind > ${glsl(kinds.front - 0.5)} && vKind < ${glsl(kinds.rearTyre + 0.5)}) {
    vec2 rimAt = streetRolled(vRest.yz - rimHub, vCar.w);
    streetHigh = rimHub.x + rimAt.x;
    float rimSide = vRest.x < 0.0 ? -1.0 : 1.0, rimSpun = min(floor(vCar.w * ${glsl(1 / Math.PI / 2)}) / ${glsl(wheel.steps)}, 1.0) * uStreet.z, rimSoft = max(restPixel / rimWide, ${glsl(wheel.soft)});${RIM[part]}
    vec2 rimWay = rimSeen / max(length(rimSeen), 0.001);
    vec3 rimAxle = vAcross * rimSide, rimUp = viewMatrix[1].xyz;
    float rimSheen = mix(${range(wheel.sheen)}, pow(max(abs(dot(rimWay, vec2(${range(wheel.toward)}))), 0.0), ${glsl(wheel.sharp)}));
    diffuseColor.rgb = mix(diffuseColor.rgb, rimTone.rgb * mix(1.0, rimSheen, rimSpun), rimShare);
    roughnessFactor = mix(roughnessFactor, ${glsl(wheel.rough)}, rimShare);
    metalnessFactor = mix(metalnessFactor, rimTone.a, rimShare);
    normal = normalize(mix(normal, normalize(rimAxle + (rimUp * rimWay.x + cross(vAcross, rimUp) * rimWay.y) * ${glsl(wheel.dish)}), rimSpun * rimShare) + rimAxle * 0.001);
  }
  float streetGlow = 0.0;
  if (vKind == ${glsl(kinds.tail)}) streetGlow = mix(${glsl(glow.tailDay)}, ${glsl(glow.tailNight)}, uStreet.x) + vCar.y * ${glsl(glow.brake * 0.6)};
  else if (vKind == ${glsl(kinds.brake)}) streetGlow = vCar.y * ${glsl(glow.brake)};
  else if (vKind == ${glsl(kinds.day)}) streetGlow = mix(${glsl(glow.day)}, ${glsl(glow.dayNight)}, uStreet.x);
  else if (vKind == ${glsl(kinds.turn)}) streetGlow = vCar.z * uStreet.y * ${glsl(glow.turn)};
  totalEmissiveRadiance += (diffuseColor.rgb * streetGlow + ${vec3(lamp.colour)} * lampCore * mix(${glsl(lamp.day)}, ${glsl(lamp.dusk)}, uStreet.x)) * uStreet.z;`;

const SURFACE: Readonly<Record<StreetPart, string>> = {
  Body: `float streetCoat = 1.0, streetHaze = 0.0;
vec2 streetSwell = vec2(0.0);${PAINTED}`,
  Trim: `float streetCoat = 0.0;
roughnessFactor = vLook.x;
metalnessFactor = vLook.y;${fitted('Trim')}`,
  Glass: `float streetCoat = 0.0;
streetGrime(vRest);
diffuseColor.rgb *= mix(1.0, ${glsl(lamp.clear)}, step(0.3, diffuseColor.g));
float streetFilm = ${glsl(STREET_CAR.glass.film)} * (0.35 + 0.8 * streetFine.r + 0.4 * streetFine.g) * (${glsl(dirt.filth[0])} + ${glsl(dirt.filth[1])} * fract(vCar.x * 0.618 + 0.3));
roughnessFactor = max(vLook.x, ${glsl(STREET_CAR.glass.roughness)}) + 0.3 * streetFilm;
metalnessFactor = 0.0;
diffuseColor = vec4(mix(diffuseColor.rgb, ${vec3(dirt.colour)}, streetFilm), diffuseColor.a + (1.0 - diffuseColor.a) * streetFilm * ${glsl(STREET_CAR.glass.cover)});`,
  Far: `float streetCoat = 0.0, streetHaze = 0.0;
vec2 streetSwell = vec2(0.0);
roughnessFactor = vLook.x;
metalnessFactor = vLook.y;
if (vKind == ${glsl(kinds.paint)}) {${PAINTED}
} else {${fitted('Far')}
}`,
};

const COATED = `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat *= streetCoat;
  material.clearcoatRoughness = min(material.clearcoatRoughness + streetHaze, 1.0);
  float streetUnder = mix(1.0, ${glsl(paint.under)}, streetCoat);
  material.specularColor *= streetUnder;
  material.specularF90 *= streetUnder;
  material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
#endif`;

const SHADED = `#include <lights_fragment_maps>
${carShade('(vec4(cross(vAcross, viewMatrix[1].xyz), 0.0) * viewMatrix).xyz', 'uStreet.x')}
${TRAFFIC_MIRROR}
float streetFacing = max(dot(geometryNormal, geometryViewDir), 0.0), streetRoom = streetAo * mix(${glsl(shade.low)}, 1.0, smoothstep(${glsl(shade.from)}, ${glsl(shade.to)}, streetHigh));
#if defined( RE_IndirectDiffuse )
  irradiance *= streetRoom;
  iblIrradiance *= streetRoom;
#endif
#if defined( RE_IndirectSpecular )
  radiance *= landMirror(reflect(-geometryViewDir, geometryNormal), material.roughness) * clamp(pow(max(streetFacing + streetAo, 0.0), exp2(-16.0 * material.roughness - 1.0)) - 1.0 + streetAo, 0.0, 1.0);
  #ifdef USE_CLEARCOAT
    clearcoatRadiance *= landMirror(reflect(-geometryViewDir, normalize(geometryClearcoatNormal + vec3(streetSwell, 0.0))), material.clearcoatRoughness) * clamp(pow(max(streetFacing + streetAo, 0.0), exp2(-16.0 * material.clearcoatRoughness - 1.0)) - 1.0 + streetAo, 0.0, 1.0);
  #endif
#endif`;

const SOFTENED = `#include <lights_fragment_end>
reflectedLight.directSpecular /= 1.0 + dot(reflectedLight.directSpecular, vec3(0.2126, 0.7152, 0.0722)) / ${glsl(STREET_CAR.sparkle)};
#ifdef USE_CLEARCOAT
  clearcoatSpecularDirect /= 1.0 + dot(clearcoatSpecularDirect, vec3(0.2126, 0.7152, 0.0722)) / ${glsl(STREET_CAR.sparkle)};
#endif`;

const PANE = `float paneMirror = 0.04 + 0.96 * pow(max(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 0.0), 5.0), paneCover = clamp(diffuseColor.a + (1.0 - diffuseColor.a) * paneMirror, ${glsl(STREET_CAR.glass.least)}, 1.0);
outgoingLight = (totalDiffuse * diffuseColor.a + totalSpecular) / paneCover;
diffuseColor.a = paneCover;
#include <opaque_fragment>`;

function swap(source: string, target: string, next: string): string {
  if (!source.includes(target)) throw new Error(`the street car shader has no ${target}`);
  return source.replace(target, next);
}

export function streetVertex(source: string, part: StreetPart = 'Trim'): string {
  const declared = swap(source, '#include <common>', `#include <common>\n${VERTEX_DECLARE}`);
  return swap(swap(declared, '#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERTEX_NORMAL}`), '#include <begin_vertex>', `#include <begin_vertex>\n${vertexPlace(part)}`);
}

export function streetFragment(source: string, part: StreetPart): string {
  let next = swap(source, '#include <common>', `#include <common>\n${FRAGMENT_DECLARE}`);
  next = swap(next, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nfloat streetAo = vLook.z, streetHigh = vRest.y;\n${SURFACE[part]}`);
  next = swap(next, '#include <lights_physical_fragment>', COATED);
  next = swap(swap(next, '#include <lights_fragment_maps>', SHADED), '#include <lights_fragment_end>', SOFTENED);
  return part === 'Glass' ? swap(next, '#include <opaque_fragment>', PANE) : next;
}

export function dressStreet<T extends THREE.MeshStandardMaterial>(material: T, part: StreetPart, uniforms: StreetUniforms): T {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = streetVertex(shader.vertexShader, part);
    shader.fragmentShader = streetFragment(shader.fragmentShader, part);
  };
  material.customProgramCacheKey = () => `${key()}|street-${part}`;
  return material;
}

export function streetMaterial(part: StreetPart): THREE.MeshStandardMaterial {
  const { metalness, roughness, coat: clearcoat, coatRoughness: clearcoatRoughness } = STREET_CAR.paint;
  switch (part) {
    case 'Body': return new THREE.MeshPhysicalMaterial({ name: part, metalness, roughness, clearcoat, clearcoatRoughness });
    case 'Far': return new THREE.MeshPhysicalMaterial({ name: part, vertexColors: true, clearcoat, clearcoatRoughness });
    case 'Glass': return new THREE.MeshStandardMaterial({ name: part, vertexColors: true, transparent: true, depthWrite: false });
    case 'Trim': return new THREE.MeshStandardMaterial({ name: part, vertexColors: true });
  }
}

export function standingStreetCar(scene: THREE.Object3D, paint: THREE.ColorRepresentation): THREE.Group {
  const car = openStreetCar(scene), group = new THREE.Group();
  if (!car) throw new Error('this file holds no street car');
  const uniforms = streetUniforms(car.axles, false);
  for (const [part, geometry] of car.parts) {
    if (part === 'Far') continue;
    const mesh = new THREE.Mesh(geometry, dressStreet(streetMaterial(part), part, uniforms));
    mesh.material.defines = { ...mesh.material.defines, STREET_ALIKE: '' };
    if (part === 'Body') mesh.material.color.set(paint);
    mesh.name = part;
    group.add(mesh);
  }
  return group;
}
