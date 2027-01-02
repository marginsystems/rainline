import * as THREE from 'three';
import type { MirageUniforms } from './finish.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';
import { TURN_GLSL } from './turning.ts';

export const FLAME = {
  long: 128,
  short: 46,
  wide: 4.5,
  narrow: 1.9,
  ramp: 2.4,
  swell: 0.95,
  reach: 17,
  start: 1.4,
  edge: [4.4, 1.28, 0.2],
  core: [15, 10.4, 5.4],
  knot: [9, 7.4, 5.2],
  knotEvery: 7.4,
  halo: { metres: 215, colour: [1, 0.56, 0.23], pale: [0.72, 0.62, 0.42], paleFrom: [0.12, 0.6], gain: 0.36, day: 0.16, tight: 40, wide: 0.075 },
  splash: { metres: 74, tall: 0.34, colour: [1, 0.6, 0.26], gain: 1.2 },
  far: 1380,
} as const;

export interface FlameState {
  readonly thrust: number;
  readonly full: number;
  readonly clock: number;
  readonly gap: number;
}

export interface FlameView {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly from: THREE.Vector3;
  readonly along: THREE.Vector3;
  show(state: FlameState): void;
}

export const flameLength = (thrust: number, full: number): number => (FLAME.short + (FLAME.long - FLAME.short) * full) * Math.min(1, thrust * FLAME.ramp);

export const splashShare = (gap: number, length: number): number => Math.max(0, 1 - gap / Math.max(length, 1));

const VERTEX = `attribute float aKind;
uniform vec3 uFrom; uniform vec3 uAlong; uniform float uLength; uniform float uPadY; uniform float uFlameWide;
varying vec4 vShape; varying vec3 vPlace;
void main(){
  vec3 eye = cameraPosition - uFrom;
  float pull = min(1.0, ${number(FLAME.far)} / length(eye));
  vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  vec3 real;
  if (aKind < 0.5) {
    vec3 side = cross(uAlong, normalize(eye));
    side /= max(length(side), 0.25);
    float down = (position.y * 0.5 + 0.5) * (uLength * 1.12 + 4.0) - ${number(FLAME.start)}, across = position.x * ${number(FLAME.reach)} * uFlameWide;
    real = uFrom + uAlong * down + side * across;
    vShape = vec4(across, down, 0.0, aKind);
  } else if (aKind < 1.5) {
    real = uFrom + uAlong * uLength * 0.3 + (right * position.x + up * position.y) * ${number(FLAME.halo.metres)};
    vShape = vec4(position.xy, 0.0, aKind);
  } else {
    real = vec3(uFrom.x, uPadY, uFrom.z) + right * position.x * ${number(FLAME.splash.metres)} + vec3(0.0, 1.0, 0.0) * position.y * ${number(FLAME.splash.metres * FLAME.splash.tall)};
    vShape = vec4(position.xy, 0.0, aKind);
  }
  vPlace = cameraPosition + (real - cameraPosition) * pull;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const FRAGMENT = `uniform float uTime; uniform float uLength; uniform float uBurn; uniform float uSplash; uniform float uFlameWide; uniform float fogDensity;
varying vec4 vShape; varying vec3 vPlace;
${TURN_GLSL}
float flameHash(vec2 p){ return fract(sin(dot(p, vec2(41.31, 289.17))) * 43758.5453); }
float flameNoise(vec2 p){
  vec2 cell = floor(p), part = fract(p);
  part = part * part * (3.0 - 2.0 * part);
  return mix(mix(flameHash(cell), flameHash(cell + vec2(1.0, 0.0)), part.x), mix(flameHash(cell + vec2(0.0, 1.0)), flameHash(cell + vec2(1.0, 1.0)), part.x), part.y);
}
void main(){
  vec3 toPlace = vPlace - cameraPosition;
  float metres = length(toPlace), night = nightAt(toPlace / metres);
  vec3 colour;
  if (vShape.w < 0.5) {
    float down = max(vShape.y, 0.0), share = down / max(uLength, 1.0);
    float wave = flameNoise(vec2(vShape.x * 0.2 + 7.0, vShape.y * 0.07 - uTime * 8.0)), fine = flameNoise(vec2(vShape.x * 0.55, vShape.y * 0.19 - uTime * 15.0));
    float wide = ${number(FLAME.wide)} * uFlameWide * (1.0 + ${number(FLAME.swell)} * (1.0 - exp(-down / 24.0))) * (0.76 + 0.36 * wave + 0.16 * fine), away = abs(vShape.x) / wide;
    float body = (1.0 - smoothstep(0.3, 1.0, away)) * (1.0 - smoothstep(0.42, 1.0, share + (wave - 0.5) * 0.34)) * smoothstep(-${number(FLAME.start)}, 0.6, vShape.y);
    float core = exp(-away * away * 4.6) * exp(-share * 2.5) * body;
    float knot = pow(max(cos(down * ${number(Math.PI * 2 / FLAME.knotEvery)}), 0.0), 5.0) * exp(-down / 27.0) * exp(-away * away * 9.0) * body;
    colour = ${vector(FLAME.edge)} * body * (0.5 + 0.7 * wave) + ${vector(FLAME.core)} * core + ${vector(FLAME.knot)} * knot;
  } else if (vShape.w < 1.5) {
    float r = length(vShape.xy);
    float soft = max(1.0 - r, 0.0);
    colour = mix(${vector(FLAME.halo.colour)}, ${vector(FLAME.halo.pale)}, smoothstep(${FLAME.halo.paleFrom.map(number).join(', ')}, r)) * ${number(FLAME.halo.gain)} * mix(${number(FLAME.halo.day)}, 1.0, night) * (soft * soft / (1.0 + r * r * ${number(FLAME.halo.tight)}) + ${number(FLAME.halo.wide)} * soft * soft * soft);
  } else {
    float r = length(vShape.xy), churn = flameNoise(vShape.xy * vec2(9.0, 4.0) + vec2(-sign(vShape.x) * uTime * 5.0, -uTime * 2.0));
    colour = ${vector(FLAME.splash.colour)} * ${number(FLAME.splash.gain)} * uSplash * pow(max(1.0 - r, 0.0), 2.2) * (0.6 + 0.7 * churn);
  }
  float air = max(metres - 70.0, 0.0);
  gl_FragColor = vec4(colour * uBurn * exp(-fogDensity * fogDensity * air * air * 0.7), 0.0);
}`;

export function buildFlame(shared: MirageUniforms, padY: number, order: number): FlameView {
  const geometry = new THREE.InstancedBufferGeometry(), from = new THREE.Vector3(0, -1000, 0), along = new THREE.Vector3(0, -1, 0);
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array([1, 0, 2]), 1));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = 3;
  const own = { uTime: { value: 0 }, uLength: { value: 1 }, uBurn: { value: 0 }, uSplash: { value: 0 }, uFlameWide: { value: 1 } };
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...own, uTurn: shared.uTurn, uFrom: { value: from }, uAlong: { value: along }, uPadY: { value: padY } };
  const material = new THREE.ShaderMaterial({ name: 'launch flame', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'launch flame';
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.visible = false;
  return {
    mesh, from, along,
    show({ thrust, full, clock, gap }) {
      const length = flameLength(thrust, full);
      own.uTime.value = clock;
      own.uLength.value = Math.max(length, 1);
      own.uBurn.value = thrust;
      own.uFlameWide.value = (FLAME.narrow + (FLAME.wide - FLAME.narrow) * full) / FLAME.wide;
      own.uSplash.value = splashShare(gap, length);
      mesh.visible = thrust > 0;
    },
  };
}
