import * as THREE from 'three';
import { PLATES, plateTexture } from './traffic-plates.ts';

export const STREET_CAR = {
  parts: ['Body', 'Trim', 'Glass', 'Far'],
  kinds: { tail: 1, brake: 2, day: 3, turn: 4, plate: 5, front: 6, rear: 7, frontTyre: 8, rearTyre: 9, paint: 10 },
  paint: { metalness: 0.08, roughness: 0.48, coat: 1, coatRoughness: 0.1 },
  glass: { roughness: 0.07, least: 0.02 },
  flake: { size: 0.0012, tilt: 0.34, pixels: 1.6, fade: 0.8 },
  dirt: { colour: [0.19, 0.163, 0.13], sill: [0.2, 0.66], most: 0.36, tail: [1.55, 2.2], tailHigh: [0.5, 1.05], tailMost: 0.13, roughness: 0.86, metres: 0.21 },
  plate: { ground: [0.8, 0.8, 0.77], ink: [0.012, 0.012, 0.014], raised: 0.5 },
  tread: { ribs: 0.036, rib: 0.0032, blocks: 58, block: 0.12, depth: 0.55, side: 0.084, ring: 0.0016 },
  glow: { tailDay: 0.5, tailNight: 1.7, brake: 4.2, day: 1.15, dayNight: 1.7, turn: 2.6 },
  axles: [0.33, 1.3, -1.3],
  sparkle: 2.4,
  reflection: 0.8,
} as const;

export type StreetPart = (typeof STREET_CAR.parts)[number];

export interface StreetUniforms {
  readonly tPlates: THREE.IUniform<THREE.Texture>;
  readonly uStreet: THREE.IUniform<THREE.Vector4>;
  readonly uAxles: THREE.IUniform<THREE.Vector3>;
  readonly uOneCar: THREE.IUniform<THREE.Vector4>;
}

export interface StreetCar {
  readonly parts: ReadonlyMap<StreetPart, THREE.BufferGeometry>;
  readonly axles: THREE.Vector3;
  readonly bounds: THREE.Box3;
}

let plates: THREE.DataTexture | null = null;

export function streetUniforms(axles: THREE.Vector3, running: boolean, plate = 0): StreetUniforms {
  plates ??= plateTexture();
  return { tPlates: { value: plates }, uStreet: { value: new THREE.Vector4(0, 0, running ? 1 : 0, 0) }, uAxles: { value: axles }, uOneCar: { value: new THREE.Vector4(plate, 0, 0, 0) } };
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
flat varying vec4 vCar;`;

const VERTEX_DECLARE = `
attribute vec4 _look;
#if defined( USE_INSTANCING ) && !defined( STREET_ALIKE )
  attribute vec4 aCar;
#endif
uniform vec3 uAxles;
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
bool streetWheel = vKind > ${glsl(STREET_CAR.kinds.front - 0.5)} && vKind < ${glsl(STREET_CAR.kinds.rearTyre + 0.5)};
if (streetWheel) objectNormal.yz = rolled(objectNormal.yz, vCar.w);`;

const VERTEX_PLACE = `
vRest = position;
vStreetUv = uv;
if (streetWheel) {
  vec2 streetHub = vec2(uAxles.x, mod(vKind, 2.0) < 0.5 ? uAxles.y : uAxles.z);
  transformed.yz = rolled(transformed.yz - streetHub, vCar.w) + streetHub;
}
#if defined( USE_COLOR_ALPHA ) && defined( USE_INSTANCING_COLOR )
  if (abs(vKind - ${glsl(STREET_CAR.kinds.paint)}) > 0.5) vColor = color;
#endif`;

const { flake, dirt, plate, tread, glow, kinds } = STREET_CAR;

const FRAGMENT_DECLARE = `${VARYINGS}
uniform sampler2D tPlates;
uniform vec4 uStreet;
float streetHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float streetNoise(vec2 p){
  vec2 cell = floor(p), at = fract(p);
  at = at * at * (3.0 - 2.0 * at);
  return mix(mix(streetHash(cell), streetHash(cell + vec2(1.0, 0.0)), at.x), mix(streetHash(cell + vec2(0.0, 1.0)), streetHash(cell + 1.0), at.x), at.y);
}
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
float streetDirt(vec3 p){
  vec2 across = vec2(p.z + p.x, p.y) / ${glsl(dirt.metres)};
  float cloud = 0.45 + 0.4 * streetNoise(across) + 0.3 * streetNoise(across * 3.7 + 5.1);
  float sill = 1.0 - smoothstep(${range(dirt.sill)}, p.y), tail = smoothstep(${range(dirt.tail)}, -p.z) * (1.0 - smoothstep(${range(dirt.tailHigh)}, p.y));
  return clamp((sill * ${glsl(dirt.most)} + tail * ${glsl(dirt.tailMost)}) * cloud, 0.0, 1.0);
}`;

const PAINTED = `
  vec3 restAcross = dFdx(vRest), restDown = dFdy(vRest);
  normal = normalize(normal + flakeTilt(vRest, max(length(restAcross), length(restDown))));
  float streetDust = streetDirt(vRest);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(dirt.colour)}, streetDust);
  roughnessFactor = mix(${glsl(STREET_CAR.paint.roughness)}, ${glsl(dirt.roughness)}, streetDust);
  metalnessFactor = ${glsl(STREET_CAR.paint.metalness)} * (1.0 - streetDust);
  streetCoat = 1.0 - 0.8 * streetDust;`;

const FITTED = `
  vec2 plateAcross = dFdx(vStreetUv), plateDown = dFdy(vStreetUv);
  if (vKind == ${glsl(kinds.plate)}) {
    vec2 plateShare = vec2(${glsl(1 / PLATES.sheet.columns)}, ${glsl(1 / PLATES.sheet.rows)}), plateCell = vec2(mod(vCar.x, ${glsl(PLATES.sheet.columns)}), floor(vCar.x / ${glsl(PLATES.sheet.columns)} + 0.001));
    float ink = textureGrad(tPlates, (plateCell + clamp(vStreetUv, 0.002, 0.998)) * plateShare, plateAcross * plateShare, plateDown * plateShare).r;
    diffuseColor.rgb = mix(${vec3(plate.ground)}, ${vec3(plate.ink)}, ink);
  } else if (vKind > ${glsl(kinds.frontTyre - 0.5)} && vKind < ${glsl(kinds.rearTyre + 0.5)}) {
    float across = abs(vStreetUv.y), wide = max(abs(plateAcross.y) + abs(plateDown.y), 0.0002), turn = abs(fract(vStreetUv.x * ${glsl(tread.blocks)} + across * 9.0) - 0.5) * 2.0;
    float rib = 1.0 - smoothstep(${glsl(tread.rib)} - wide, ${glsl(tread.rib)} + wide, abs(across - ${glsl(tread.ribs)})) + 1.0 - smoothstep(${glsl(tread.rib)} - wide, ${glsl(tread.rib)} + wide, across);
    float block = (1.0 - smoothstep(${glsl(tread.block)}, ${glsl(tread.block)} + 0.12, turn)) * smoothstep(${glsl(tread.ribs)}, ${glsl(tread.ribs)} + 0.006, across) * (1.0 - smoothstep(0.002, 0.012, wide));
    diffuseColor.rgb *= 1.0 - ${glsl(tread.depth)} * clamp(rib + block, 0.0, 1.0) * (1.0 - step(${glsl(tread.side)}, across));
    diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(dirt.colour)}, 0.16 * smoothstep(0.02, ${glsl(tread.side)}, across));
  }
  float streetGlow = 0.0;
  if (vKind == ${glsl(kinds.tail)}) streetGlow = mix(${glsl(glow.tailDay)}, ${glsl(glow.tailNight)}, uStreet.x) + vCar.y * ${glsl(glow.brake * 0.6)};
  else if (vKind == ${glsl(kinds.brake)}) streetGlow = vCar.y * ${glsl(glow.brake)};
  else if (vKind == ${glsl(kinds.day)}) streetGlow = mix(${glsl(glow.day)}, ${glsl(glow.dayNight)}, uStreet.x);
  else if (vKind == ${glsl(kinds.turn)}) streetGlow = vCar.z * uStreet.y * ${glsl(glow.turn)};
  totalEmissiveRadiance += diffuseColor.rgb * streetGlow * uStreet.z;`;

const SURFACE: Readonly<Record<StreetPart, string>> = {
  Body: `float streetCoat = 1.0;${PAINTED}`,
  Trim: `float streetCoat = 0.0;
roughnessFactor = vLook.x;
metalnessFactor = vLook.y;${FITTED}`,
  Glass: `float streetCoat = 0.0;
roughnessFactor = max(vLook.x, ${glsl(STREET_CAR.glass.roughness)});
metalnessFactor = 0.0;`,
  Far: `float streetCoat = 0.0;
roughnessFactor = vLook.x;
metalnessFactor = vLook.y;
if (vKind == ${glsl(kinds.paint)}) {${PAINTED}
} else {${FITTED}
}`,
};

const COATED = `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat *= streetCoat;
#endif`;

const SHADED = `#include <lights_fragment_maps>
float streetFacing = max(dot(geometryNormal, geometryViewDir), 0.0);
#if defined( RE_IndirectDiffuse )
  irradiance *= vLook.z;
  iblIrradiance *= vLook.z;
#endif
#if defined( RE_IndirectSpecular )
  radiance *= clamp(pow(max(streetFacing + vLook.z, 0.0), exp2(-16.0 * material.roughness - 1.0)) - 1.0 + vLook.z, 0.0, 1.0);
  #ifdef USE_CLEARCOAT
    clearcoatRadiance *= clamp(pow(max(streetFacing + vLook.z, 0.0), exp2(-16.0 * material.clearcoatRoughness - 1.0)) - 1.0 + vLook.z, 0.0, 1.0);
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

export function streetVertex(source: string): string {
  const declared = swap(source, '#include <common>', `#include <common>\n${VERTEX_DECLARE}`);
  return swap(swap(declared, '#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERTEX_NORMAL}`), '#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_PLACE}`);
}

export function streetFragment(source: string, part: StreetPart): string {
  let next = swap(source, '#include <common>', `#include <common>\n${FRAGMENT_DECLARE}`);
  next = swap(next, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${SURFACE[part]}`);
  next = swap(next, '#include <lights_physical_fragment>', COATED);
  next = swap(swap(next, '#include <lights_fragment_maps>', SHADED), '#include <lights_fragment_end>', SOFTENED);
  return part === 'Glass' ? swap(next, '#include <opaque_fragment>', PANE) : next;
}

export function dressStreet<T extends THREE.MeshStandardMaterial>(material: T, part: StreetPart, uniforms: StreetUniforms): T {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = streetVertex(shader.vertexShader);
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
