import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { LIGHT_GLSL } from '../../fx/craft-light.ts';
import { seaTextures, type SeaTextures } from '../../fx/sea-textures.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import type { MirageUniforms } from './finish.ts';
import { glslNumber as number } from './glsl.ts';

type Pair = readonly [number, number];

export interface Course {
  readonly kind: 'yacht' | 'launch';
  readonly centre: Pair;
  readonly axes: Pair;
  readonly turn: number;
  readonly period: number;
  readonly phase: number;
  readonly size: number;
  readonly paint: number;
  readonly key: number;
  readonly trim: number;
  readonly lean: number;
  readonly lead: number;
  readonly lasts: number;
  readonly arms: { readonly from: number; readonly spread: number; readonly foam: number; readonly fades: number };
  readonly core: { readonly half: number; readonly foam: number; readonly fades: number };
}

export const COURSES: readonly Course[] = [
  { kind: 'launch', centre: [-165, 14], axes: [128, 44], turn: -0.12, period: 60, phase: 2.1, size: 0.98, paint: 8, key: 0.31, trim: 0.05, lean: 0.045, lead: 0.62, lasts: 28, arms: { from: 1.7, spread: 1.55, foam: 1, fades: 14 }, core: { half: 1.9, foam: 1, fades: 13 } },
  { kind: 'yacht', centre: [-138, -206], axes: [92, 34], turn: 0.05, period: 136, phase: 5.2, size: 1.06, paint: 8, key: 0.77, trim: 0, lean: -0.2, lead: 1.7, lasts: 20, arms: { from: 1.2, spread: 0.42, foam: 0.5, fades: 6 }, core: { half: 0.85, foam: 0.55, fades: 6 } },
];

export const WAKE = {
  name: 'boat-wakes',
  order: -1,
  lift: 0.05,
  steps: 84,
  margin: 1.35,
  edge: 1.4,
  lace: { fine: 1.7, coarse: 7.3, broad: 23, share: 0.45, soft: 0.16 },
  uneven: [0.66, 1.25],
  arm: { wide: [0.32, 0.075], curve: 0.92 },
  grows: 0.13,
  slope: 1.4,
  even: [0.06, 0.3],
  opacity: 0.94,
  far: 0.95,
} as const;

const TURN = Math.PI * 2;

export function courseAt({ centre: [cx, cz], axes: [a, b], turn, period, phase }: Course, seconds: number): { readonly x: number; readonly z: number; readonly yaw: number; readonly speed: number } {
  const at = phase + seconds / period * TURN, c = Math.cos(turn), s = Math.sin(turn), along = Math.cos(at) * a, across = Math.sin(at) * b, ahead = -Math.sin(at) * a, aside = Math.cos(at) * b, dx = c * ahead - s * aside, dz = s * ahead + c * aside;
  return { x: cx + c * along - s * across, z: cz + s * along + c * across, yaw: Math.atan2(dx, dz), speed: Math.hypot(dx, dz) * TURN / period };
}

const place = new THREE.Vector3(), way = new THREE.Quaternion(), lean = new THREE.Euler(0, 0, 0, 'YXZ'), size = new THREE.Vector3();

export function boatPose(course: Course, seconds: number, into: THREE.Matrix4): THREE.Matrix4 {
  const { x, z, yaw } = courseAt(course, seconds);
  return into.compose(place.set(x, SEA_LEVEL, z), way.setFromEuler(lean.set(-course.trim, yaw, course.lean)), size.setScalar(course.size));
}

const { lace, arm, uneven, even } = WAKE, pair = (values: readonly number[]): string => values.map(number).join(', ');

const VERTEX = `attribute vec4 _loop;
attribute vec4 _pace;
attribute vec4 _arms;
attribute vec4 _core;
uniform float uTime;
varying vec3 vPlace;
varying vec3 vWake;
varying vec4 vArms;
varying vec4 vCore;
void main(){
  float since = position.x * position.x * _core.w, at = _pace.z + _pace.y * (uTime + _pace.w - since), c = cos(_pace.x), s = sin(_pace.x);
  vec2 way = vec2(-sin(at) * _loop.z, cos(at) * _loop.w), loopAt = vec2(cos(at) * _loop.z, sin(at) * _loop.w);
  way = normalize(vec2(c * way.x - s * way.y, s * way.x + c * way.y));
  float reach = (_arms.x + _arms.y * pow(max(since, 0.0), ${number(arm.curve)})) * ${number(WAKE.margin)} + ${number(WAKE.edge)};
  vec2 here = _loop.xy + vec2(c * loopAt.x - s * loopAt.y, s * loopAt.x + c * loopAt.y) + vec2(way.y, -way.x) * position.y * reach;
  vWake = vec3(since, position.y * reach, position.x);
  vArms = _arms;
  vCore = _core;
  vPlace = vec3(here.x, ${number(SEA_LEVEL + WAKE.lift)}, here.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tFoam;
varying vec3 vPlace;
varying vec3 vWake;
varying vec4 vArms;
varying vec4 vCore;
${LIGHT_GLSL}
void main(){
  float since = vWake.x, aside = abs(vWake.y), pixel = max(length(dFdx(vPlace.xz)), length(dFdy(vPlace.xz))), across = length(vec2(dFdx(vWake.y), dFdy(vWake.y)));
  vec3 fine = texture2D(tFoam, vPlace.xz / ${number(lace.fine)}).rgb, coarse = texture2D(tFoam, vPlace.xz / ${number(lace.coarse)} + 0.37).rgb;
  float broad = texture2D(tFoam, vPlace.zx / ${number(lace.broad)} + 0.11).r, torn = mix(${pair(uneven)}, smoothstep(0.25, 0.75, coarse.r * 0.5 + broad * 0.5));
  float shoulder = vArms.x + vArms.y * pow(max(since, 0.0), ${number(arm.curve)}), crest = ${number(arm.wide[0])} + ${number(arm.wide[1])} * since, wide = crest + across * 0.7;
  float ridge = bell(aside + (coarse.r - 0.5) * crest, shoulder, wide) * exp(-since / vCore.z) * vArms.z * smoothstep(0.0, 0.25, since) * crest / wide;
  float half0 = vCore.x * (1.0 + ${number(WAKE.grows)} * since) * (0.8 + 0.4 * coarse.g);
  float churn = (1.0 - smoothstep(half0 * 0.55, half0 + across * 0.5, aside)) * exp(-since / vArms.w) * vCore.y * smoothstep(0.1, 0.8, since);
  float amount = (1.0 - (1.0 - clamp(ridge * torn, 0.0, 1.0)) * (1.0 - clamp(churn * torn, 0.0, 1.0))) * (1.0 - smoothstep(0.82, 1.0, vWake.z));
  float order = mix(fine.r, coarse.r, ${number(lace.share)}), cut = 1.0 - amount;
  float cover = smoothstep(cut - ${number(lace.soft)}, cut + ${number(lace.soft)}, order) * smoothstep(0.02, 0.12, amount);
  float alpha = mix(cover, amount * ${number(WAKE.far)}, smoothstep(${pair(even)}, pixel)) * ${number(WAKE.opacity)};
  if (alpha < 0.004) discard;
  vec3 normal = normalize(vec3((0.5 - fine.g) * ${number(WAKE.slope)}, 1.0, (0.5 - fine.b) * ${number(WAKE.slope)}));
  gl_FragColor = vec4(throughAir(frothLit(normal, clamp((order - cut) * 2.2 + 0.4, 0.0, 1.0)), length(cameraPosition - vPlace)) * alpha, alpha);
}`;

export const WAKE_SHADERS = [VERTEX, FRAGMENT] as const;

export function wakeGeometry(courses: readonly Course[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry(), places: number[] = [], faces: number[] = [];
  for (let i = 0; i <= WAKE.steps; i++) for (const side of [-1, 1]) places.push(i / WAKE.steps, side, 0);
  for (let i = 0; i < WAKE.steps; i++) faces.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const give = (name: string, valueOf: (course: Course) => readonly number[]): void => { geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(courses.flatMap((course) => [...valueOf(course)])), 4)); };
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3)).setIndex(faces);
  give('_loop', ({ centre, axes }) => [...centre, ...axes]);
  give('_pace', ({ turn, period, phase, lead }) => [turn, TURN / period, phase, lead]);
  give('_arms', ({ arms, core }) => [arms.from, arms.spread, arms.foam, core.fades]);
  give('_core', ({ core, arms, lasts }) => [core.half, core.foam, arms.fades, lasts]);
  geometry.instanceCount = courses.length;
  return geometry;
}

export interface BoatWakes {
  readonly mesh: THREE.Mesh;
  around(course: Course): THREE.Sphere;
  update(night: number): void;
}

export function buildWakes(shared: Pick<MirageUniforms, 'uTime'>, textures: Pick<SeaTextures, 'foam' | 'load'> = seaTextures(), courses: readonly Course[] = COURSES): BoatWakes {
  const uDaylight = { value: 1 }, uniforms = { tFoam: { value: textures.foam }, uTime: shared.uTime, uDaylight, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 2000 } };
  const material = new THREE.ShaderMaterial({ name: WAKE.name, uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(wakeGeometry(courses), material);
  const around = ({ centre: [x, z], axes, arms, lasts }: Course): THREE.Sphere => new THREE.Sphere(new THREE.Vector3(x, SEA_LEVEL, z), Math.max(...axes) + (arms.from + arms.spread * lasts) * WAKE.margin + WAKE.edge);
  const [first, ...rest] = courses.map(around);
  if (first) mesh.geometry.boundingSphere = rest.reduce((whole, one) => whole.union(one), first);
  mesh.name = WAKE.name;
  mesh.renderOrder = WAKE.order;
  mesh.layers.set(UNREFLECTED_LAYER);
  let asked = false;
  return {
    mesh, around,
    update(night) {
      uDaylight.value = 1 - night;
      if (asked) return;
      asked = true;
      textures.load().catch((error: unknown) => console.warn('The boats keep their foam to themselves.', error));
    },
  };
}
