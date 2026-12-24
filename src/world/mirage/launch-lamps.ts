import * as THREE from 'three';
import { POINT_SCALE } from '../../render/point-size.ts';
import type { MirageUniforms } from './finish.ts';
import { glslNumber as number, glslVectors as vectors } from './glsl.ts';
import { TURN_GLSL } from './turning.ts';

export const LAUNCH_LAMPS = {
  values: 8,
  kinds: ['flood', 'red', 'work', 'white'],
  tones: [[7.5, 7, 6], [3.4, 0.17, 0.06], [2.7, 1.95, 1.2], [2.3, 2.4, 2.5]],
  glare: [3.1, 2.3, 1.7, 1.9],
  leastPixels: 1.15,
  faceLeast: 0.12,
  pulse: { seconds: 2.4, low: 0.22, sharp: 1.6 },
} as const;

export interface LampRow {
  readonly kind: number;
  readonly place: readonly [number, number, number];
  readonly aim: readonly [number, number, number];
  readonly size: number;
}

export function readLamps(values: unknown): readonly LampRow[] {
  if (!Array.isArray(values) || values.length === 0 || values.length % LAUNCH_LAMPS.values !== 0) throw new Error('The launch platform came without its lamps');
  const at = (i: number): number => Number(values[i]);
  return Array.from({ length: values.length / LAUNCH_LAMPS.values }, (_, row): LampRow => {
    const i = row * LAUNCH_LAMPS.values;
    return { kind: at(i), place: [at(i + 1), at(i + 2), at(i + 3)], aim: [at(i + 4), at(i + 5), at(i + 6)], size: at(i + 7) };
  });
}

export const redPulse = (seconds: number): number => LAUNCH_LAMPS.pulse.low + (1 - LAUNCH_LAMPS.pulse.low) * (0.5 - 0.5 * Math.cos(seconds / LAUNCH_LAMPS.pulse.seconds * Math.PI * 2)) ** LAUNCH_LAMPS.pulse.sharp;

const VERTEX = `attribute vec4 aLamp; attribute vec4 aAim;
uniform float uTall; uniform float uPulse; uniform float uPointScale;
varying vec2 vCorner; varying vec3 vTone; varying vec3 vPlace;
${vectors('LAMP_TONES', LAUNCH_LAMPS.tones)}
void main(){
  vec3 place = (modelMatrix * vec4(aLamp.xyz, 1.0)).xyz, eye = normalize(cameraPosition - place), aim = mat3(modelMatrix) * aAim.xyz;
  vec4 seen = viewMatrix * vec4(place, 1.0);
  int kind = int(aAim.w + 0.5);
  float pixel = 2.0 * max(-seen.z, 0.1) / max(projectionMatrix[1][1] * uTall, 0.001), least = pixel * ${number(LAUNCH_LAMPS.leastPixels)}, size = max(aLamp.w, least), held = max(size, least / uPointScale), share = size / held;
  float faced = kind == 0 ? mix(${number(LAUNCH_LAMPS.faceLeast)}, 1.0, smoothstep(-0.1, 0.9, dot(aim, eye))) : 1.0;
  vTone = LAMP_TONES[kind] * faced * (kind == 1 ? uPulse : 1.0) * max(aLamp.w * aLamp.w / (size * size), 0.3) * share * share;
  vCorner = position.xy;
  vPlace = place;
  seen.xyz += normalize(-seen.xyz) * 1.5;
  seen.xy += position.xy * held;
  gl_Position = projectionMatrix * seen;
}`;

const FRAGMENT = `uniform float fogDensity;
varying vec2 vCorner; varying vec3 vTone; varying vec3 vPlace;
${TURN_GLSL}
void main(){
  float r = length(vCorner), rest = max(1.0 - r, 0.0);
  if (rest <= 0.0) discard;
  vec3 toPlace = vPlace - cameraPosition;
  float air = max(length(toPlace) - 70.0, 0.0), night = nightAt(normalize(toPlace));
  gl_FragColor = vec4(vTone * (smoothstep(0.62, 0.9, rest) + rest * rest * rest * 0.32) * mix(0.12, 1.0, night) * exp(-fogDensity * fogDensity * air * air * 0.6), 0.0);
}`;

export interface LampsView {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  update(seconds: number): void;
}

export function buildLaunchLamps(rows: readonly LampRow[], shared: MirageUniforms, order: number): LampsView {
  const geometry = new THREE.InstancedBufferGeometry(), pulse = { value: 1 };
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setAttribute('aLamp', new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap(({ place, size, kind }) => [...place, size * (LAUNCH_LAMPS.glare[kind] ?? 1)])), 4));
  geometry.setAttribute('aAim', new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap(({ aim, kind }) => [...aim, kind])), 4));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = rows.length;
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTurn: shared.uTurn, uTall: shared.uTall, uPulse: pulse, uPointScale: POINT_SCALE };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ name: 'launch lamps', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true, premultipliedAlpha: true, depthWrite: false }));
  mesh.name = 'launch lamps';
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return { mesh, update(seconds) { pulse.value = redPulse(seconds); } };
}
