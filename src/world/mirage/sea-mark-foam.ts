import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { LIGHT_GLSL } from '../../fx/craft-light.ts';
import type { SeaTextures } from '../../fx/sea-textures.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import type { MirageUniforms } from './finish.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';

export const MARK_FOAM = {
  name: 'sea-marks-foam',
  order: -1,
  lift: 0.045,
  stream: [0.829, -0.559],
  pace: 0.42,
  room: { ahead: 1.7, behind: 5.4, aside: 3.1 },
  pulse: { pace: 1.1, turns: 40, range: [0.65, 1.25] },
  collar: { inside: 0.16, wide: [0.08, 0.24], foam: [0.62, 0.96] },
  arms: { from: 0.45, at: 0.96, opens: 0.36, curve: 0.86, wide: [0.09, 0.09], foam: 0.72, lasts: 1.6 },
  lee: { foam: 0.46, lasts: 1.35 },
  ragged: 0.34,
  lace: { fine: [0.92, 1.15], coarse: [2.7, 3.4], share: 0.42, soft: 0.13 },
  slope: 1.5,
  even: [0.05, 0.22],
  opacity: 0.86,
} as const;

export interface MarkFloat {
  readonly x: number;
  readonly z: number;
  readonly half: number;
  readonly key: number;
}

const { stream, room, pulse, collar, arms, lee, lace } = MARK_FOAM, pair = (values: readonly number[]): string => values.map(number).join(', ');

const VERTEX = `attribute vec4 _float;
varying vec3 vPlace;
varying vec4 vFloat;
const vec2 STREAM = ${vector(stream)};
void main(){
  vec2 at = vec2(mix(${number(-room.ahead)}, ${number(room.behind)}, position.x), position.y * ${number(room.aside)});
  vFloat = vec4(at, _float.zw);
  at = _float.xy + (STREAM * at.x + vec2(-STREAM.y, STREAM.x) * at.y) * _float.z;
  vPlace = vec3(at.x, ${number(SEA_LEVEL + MARK_FOAM.lift)}, at.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tFoam;
uniform float uTime;
varying vec3 vPlace;
varying vec4 vFloat;
const vec2 STREAM = ${vector(stream)};
${LIGHT_GLSL}
void main(){
  float reach = length(vFloat.xy), off = reach - 1.0, run = max(vFloat.x + ${number(arms.from)}, 0.0), aside = abs(vFloat.y);
  if (off < ${number(-collar.inside)}) discard;
  vec2 drift = vPlace.xz - STREAM * uTime * ${number(MARK_FOAM.pace)} + vFloat.w * 17.0;
  vec3 fine = texture2D(tFoam, drift / ${vector(lace.fine)}).rgb, coarse = texture2D(tFoam, drift / ${vector(lace.coarse)} + 0.37).rgb;
  float pixel = max(length(dFdx(vPlace.xz)), length(dFdy(vPlace.xz))), swell = mix(${pair(pulse.range)}, 0.5 + 0.5 * sin(uTime * ${number(pulse.pace)} + vFloat.w * ${number(pulse.turns)}));
  float ahead = max(-vFloat.x / max(reach, 0.001), 0.0), ragged = (coarse.r - 0.5) * ${number(MARK_FOAM.ragged)};
  float ring = (1.0 - smoothstep(0.0, mix(${pair(collar.wide)}, ahead) * swell, off + ragged * 0.5)) * mix(${pair(collar.foam)}, ahead);
  float shoulder = ${number(arms.at)} + ${number(arms.opens)} * pow(max(run, 0.0), ${number(arms.curve)}) + ragged * min(run, 1.0);
  float wave = bell(aside, shoulder, ${number(arms.wide[0])} + ${number(arms.wide[1])} * run) * smoothstep(0.0, 0.5, run) * exp(-run / ${number(arms.lasts)}) * ${number(arms.foam)};
  float behind = (1.0 - smoothstep(shoulder * 0.55, shoulder, aside)) * smoothstep(0.2, 1.1, vFloat.x) * exp(-max(vFloat.x - 1.0, 0.0) / ${number(lee.lasts)}) * ${number(lee.foam)};
  float amount = (1.0 - (1.0 - ring) * (1.0 - wave * swell) * (1.0 - behind * swell)) * (1.0 - smoothstep(0.8, 1.0, max(vFloat.x / ${number(room.behind)}, aside / ${number(room.aside)})));
  float order = mix(fine.r, coarse.r, ${number(lace.share)}), cut = 1.0 - amount;
  float cover = smoothstep(cut - ${number(lace.soft)}, cut + ${number(lace.soft)}, order) * smoothstep(0.02, 0.12, amount);
  float alpha = mix(cover, amount * amount * 0.8, smoothstep(${pair(MARK_FOAM.even)}, pixel)) * ${number(MARK_FOAM.opacity)};
  if (alpha < 0.004) discard;
  vec3 normal = normalize(vec3((0.5 - fine.g) * ${number(MARK_FOAM.slope)}, 1.0, (0.5 - fine.b) * ${number(MARK_FOAM.slope)}));
  gl_FragColor = vec4(throughAir(frothLit(normal, clamp((order - cut) * 2.2 + 0.25, 0.0, 1.0)), length(cameraPosition - vPlace)) * alpha, alpha);
}`;

export const MARK_FOAM_SHADERS = [VERTEX, FRAGMENT] as const;

export function foamGeometry(floats: readonly MarkFloat[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry(), { ahead, behind, aside } = room;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('_float', new THREE.InstancedBufferAttribute(new Float32Array(floats.flatMap(({ x, z, half, key }) => [x, z, half, key])), 4));
  geometry.instanceCount = floats.length;
  geometry.boundingSphere = new THREE.Sphere().setFromPoints(floats.map(({ x, z }) => new THREE.Vector3(x, SEA_LEVEL, z)));
  geometry.boundingSphere.radius += Math.hypot(Math.max(ahead, behind), aside) * Math.max(0, ...floats.map(({ half }) => half));
  return geometry;
}

export interface MarkFoam {
  readonly mesh: THREE.Mesh;
  update(night: number): void;
}

export function buildMarkFoam(floats: readonly MarkFloat[], shared: Pick<MirageUniforms, 'uTime'>, textures: Pick<SeaTextures, 'foam' | 'load'>): MarkFoam {
  const uDaylight = { value: 1 }, uniforms = { tFoam: { value: textures.foam }, uTime: shared.uTime, uDaylight, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 2000 } };
  const material = new THREE.ShaderMaterial({ name: MARK_FOAM.name, uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(foamGeometry(floats), material);
  let asked = false;
  mesh.name = MARK_FOAM.name;
  mesh.renderOrder = MARK_FOAM.order;
  mesh.layers.set(UNREFLECTED_LAYER);
  return {
    mesh,
    update(night) {
      uDaylight.value = 1 - night;
      if (asked) return;
      asked = true;
      textures.load().catch((error: unknown) => console.warn('The buoys keep their foam to themselves.', error));
    },
  };
}
