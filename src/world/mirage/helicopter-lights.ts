import * as THREE from 'three';
import { lerp, mod, smoothstep } from '../../../sim/math.ts';
import { POINT_GLSL, POINT_SCALE } from '../../render/point-size.ts';

type Triple = readonly [number, number, number];
type Pair = readonly [number, number];

export const BEATS = ['steady', 'beacon', 'strobe', 'landing', 'search'] as const;
export type Beat = (typeof BEATS)[number];

export interface HullLight {
  readonly at: Triple;
  readonly colour: Triple;
  readonly metres: number;
  readonly way: Triple;
  readonly cone: Pair;
  readonly beat: Beat;
}

const ROUND = [-1.1, -1.05] as const;

export const HULL_LIGHTS: readonly HullLight[] = [
  { at: [1.444, 0.66, -5.085], colour: [3.4, 0.16, 0.1], metres: 0.42, way: [0.82, 0, 0.57], cone: [0.5, 0.66], beat: 'steady' },
  { at: [-1.444, 0.66, -5.085], colour: [0.16, 2.8, 0.9], metres: 0.42, way: [-0.82, 0, 0.57], cone: [0.5, 0.66], beat: 'steady' },
  { at: [0, 1.39, -7.51], colour: [2.6, 2.5, 2.3], metres: 0.4, way: [0, 0, -1], cone: [0.26, 0.42], beat: 'steady' },
  { at: [0, 2.35, -7.37], colour: [5.2, 0.22, 0.12], metres: 0.8, way: [0, 1, 0], cone: ROUND, beat: 'beacon' },
  { at: [0, -0.92, -1.02], colour: [6, 6, 6.2], metres: 1.05, way: [0, -1, 0], cone: [-0.3, 0.1], beat: 'strobe' },
  { at: [0, -0.37, 3.02], colour: [4.6, 4.4, 4], metres: 0.75, way: [0, -0.35, 0.94], cone: [0.6, 0.98], beat: 'landing' },
];

export const SEARCH_LENS: HullLight = { at: [0, 0, 0.16], colour: [7, 7, 7.2], metres: 2.1, way: [0, 0, 1], cone: [0.66, 1], beat: 'search' };

export const LIGHT_BEATS = {
  day: { steady: 0.16, beacon: 0.5, strobe: 0.7 },
  beacon: { every: 1.15, lasts: 0.3 },
  strobe: { every: 1.35, second: 0.16, rise: 0.012, falls: 0.055 },
  landing: [0.3, 0.8],
  pixels: [1.5, 96],
  toward: 0.25,
  core: 22,
  halo: [5, 0.16],
  order: 5,
} as const;

const flash = (since: number): number => {
  const { rise, falls } = LIGHT_BEATS.strobe;
  return since < 0 ? 0 : since < rise ? since / rise : Math.exp((rise - since) / falls);
};

export function lightBeats(seconds: number, night: number, search: number): Readonly<Record<Beat, number>> {
  const { day, beacon, strobe, landing } = LIGHT_BEATS, turn = mod(seconds, beacon.every) / beacon.lasts, since = mod(seconds, strobe.every);
  return {
    steady: lerp(day.steady, 1, night),
    beacon: lerp(day.beacon, 1, night) * (turn < 1 ? Math.sin(turn * Math.PI) ** 2 : 0),
    strobe: lerp(day.strobe, 1, night) * Math.max(flash(since), flash(since - strobe.second)),
    landing: smoothstep(...landing, night),
    search,
  };
}

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const { pixels, toward, core, halo } = LIGHT_BEATS;

const VERTEX = `attribute vec3 aTone;
attribute vec3 aWay;
attribute vec4 aGlow;
uniform float uHeight;
uniform float uBeats[${BEATS.length}];
varying vec3 vTone;
${POINT_GLSL}
void main(){
  vec4 place = modelMatrix * vec4(position, 1.0);
  vec4 seen = viewMatrix * place;
  float away = max(-seen.z, 0.1);
  float facing = smoothstep(aGlow.y, aGlow.z, dot(normalize(mat3(modelMatrix) * aWay), normalize(cameraPosition - place.xyz)));
  float power = uBeats[int(aGlow.w + 0.5)] * facing * facing;
  float size = aGlow.x * uHeight * projectionMatrix[1][1] * 0.5 / away;
  vTone = aTone * power * min(1.0, size / ${float(pixels[0])}) * pointSize(clamp(size, ${pixels.map(float).join(', ')}));
  seen.xyz *= max(1.0 - ${float(toward)} / away, 0.5);
  gl_Position = power > 0.002 ? projectionMatrix * seen : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAGMENT = `varying vec3 vTone;
void main(){
  float away = length(gl_PointCoord - 0.5) * 2.0;
  float glow = exp(-away * away * ${float(core)}) + exp(-away * ${float(halo[0])}) * ${float(halo[1])};
  gl_FragColor = vec4(vTone * glow * (1.0 - smoothstep(0.7, 1.0, away)), 1.0);
}`;

export interface HullLights {
  readonly points: THREE.Points;
  update(beats: Readonly<Record<Beat, number>>, tall: number): void;
}

export function buildHullLights(lights: readonly HullLight[]): HullLights {
  const geometry = new THREE.BufferGeometry(), uniforms = { uHeight: { value: 1080 }, uBeats: { value: BEATS.map(() => 0) }, uPointScale: POINT_SCALE };
  const row = (name: string, wide: number, values: (light: HullLight) => readonly number[]): void => { geometry.setAttribute(name, new THREE.Float32BufferAttribute(lights.flatMap((light) => [...values(light)]), wide)); };
  row('position', 3, ({ at }) => at);
  row('aTone', 3, ({ colour }) => colour);
  row('aWay', 3, ({ way }) => way);
  row('aGlow', 4, ({ metres, cone, beat }) => [metres, ...cone, BEATS.indexOf(beat)]);
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  points.frustumCulled = false;
  points.renderOrder = LIGHT_BEATS.order;
  return {
    points,
    update(beats, tall) {
      uniforms.uHeight.value = tall;
      BEATS.forEach((beat, i) => { uniforms.uBeats.value[i] = beats[beat]; });
      points.visible = lights.some(({ beat }) => beats[beat] > 0);
    },
  };
}
