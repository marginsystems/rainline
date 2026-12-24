import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { POINT_GLSL, POINT_SCALE } from '../../render/point-size.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';

export const LAMP_POINTS = {
  from: 0.35,
  pixels: [1.5, 54],
  core: 0.16,
  halo: { fall: 5.5, share: 0.3 },
  pulse: { low: 0.12, pace: 0.42 },
} as const;

export interface LampSpot {
  readonly at: readonly [number, number, number];
  readonly colour: readonly [number, number, number];
  readonly metres: number;
  readonly pulse?: number;
}

export interface LampPoints {
  readonly points: THREE.Points;
  move(index: number, place: THREE.Vector3): void;
  update(night: number, seconds: number, tall: number): void;
}

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const { pixels, core, halo, pulse } = LAMP_POINTS;

const VERTEX = `attribute vec3 aTone;
attribute vec2 aGlow;
varying vec3 vTone;
uniform float uHeight;
uniform float uSeconds;
${POINT_GLSL}
void main(){
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  float size = aGlow.x * uHeight * projectionMatrix[1][1] * 0.5 / max(-seen.z, 0.1);
  float wave = 0.5 + 0.5 * sin((uSeconds * ${float(pulse.pace)} + aGlow.y) * 6.2832);
  float beat = aGlow.y < 0.0 ? 1.0 : mix(${float(pulse.low)}, 1.0, wave * wave);
  vTone = aTone * beat * min(1.0, size / ${float(pixels[0])}) * pointSize(clamp(size, ${pixels.map(float).join(', ')}));
  gl_Position = projectionMatrix * seen;
}`;

const FRAGMENT = `varying vec3 vTone;
uniform float uNight;
void main(){
  float away = length(gl_PointCoord - 0.5) * 2.0;
  float glow = (1.0 - smoothstep(0.0, ${float(core)}, away)) + exp(-away * ${float(halo.fall)}) * ${float(halo.share)};
  gl_FragColor = vec4(vTone * uNight * glow * (1.0 - smoothstep(0.7, 1.0, away)), 1.0);
}`;

export function buildLampPoints(spots: readonly LampSpot[]): LampPoints {
  const geometry = new THREE.BufferGeometry(), uniforms = { uNight: { value: 0 }, uHeight: { value: 720 }, uSeconds: { value: 0 }, uPointScale: POINT_SCALE }, places = new THREE.Float32BufferAttribute(spots.flatMap(({ at }) => [...at]), 3);
  geometry.setAttribute('position', places);
  geometry.setAttribute('aTone', new THREE.Float32BufferAttribute(spots.flatMap(({ colour }) => [...colour]), 3));
  geometry.setAttribute('aGlow', new THREE.Float32BufferAttribute(spots.flatMap(({ metres, pulse: beat = -1 }) => [metres, beat]), 2));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  points.frustumCulled = false;
  points.layers.set(UNREFLECTED_LAYER);
  points.layers.enable(WATER_LAYER);
  return {
    points,
    move(index, { x, y, z }) {
      places.setXYZ(index, x, y, z);
      places.needsUpdate = true;
    },
    update(night, seconds, tall) {
      uniforms.uNight.value = smoothstep(LAMP_POINTS.from, 1, night);
      uniforms.uHeight.value = tall;
      uniforms.uSeconds.value = seconds;
      points.visible = night > LAMP_POINTS.from;
    },
  };
}
