import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import type { Track } from '../../../sim/track.ts';
import { POINT_GLSL, POINT_SCALE } from '../../render/point-size.ts';
import { WATER_LAYER } from '../../render/reflection.ts';
import { BRIDGE, cableHeight, planHangers } from './bridge-plan.ts';
import { tileAt } from './place.ts';

export const CABLE_LIGHTS = {
  every: 1.05,
  foot: 4.6,
  head: 0.7,
  pearlEvery: 7.25,
  pearlLift: 0.62,
  lamp: { colour: [0.94, 0.97, 1], metres: 0.17, gain: 1.7 },
  pearl: { colour: [1, 0.9, 0.74], metres: 0.52, gain: 2.6 },
  pixels: [1.4, 26],
  shimmer: { floor: 0.42, metres: [31, 12.5], pace: [0.62, 0.41] },
  from: 0.35,
} as const;

export interface CableLight {
  readonly station: number;
  readonly side: number;
  readonly y: number;
  readonly pearl: boolean;
}

export interface CableLightsView {
  readonly points: THREE.Points;
  update(night: number, seconds: number, tall: number): void;
}

export function planCableLights(): CableLight[] {
  const { every, foot, head, pearlEvery, pearlLift } = CABLE_LIGHTS, lights: CableLight[] = [], [first, last] = BRIDGE.anchors;
  for (const { station, side, low, high } of planHangers()) for (let y = low + foot; y < high - head; y += every) lights.push({ station, side, y, pearl: false });
  for (let station: number = first + pearlEvery; station < last; station += pearlEvery) for (const side of [-1, 1]) lights.push({ station, side, y: cableHeight(station) + pearlLift, pearl: true });
  return lights;
}

const VERTEX = `attribute vec3 aTone;
attribute vec3 aGlow;
varying vec3 vTone;
uniform float uHeight;
uniform float uSeconds;
${POINT_GLSL}
void main(){
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  float size = aGlow.x * uHeight * projectionMatrix[1][1] * 0.5 / max(-seen.z, 0.1);
  float wave = sin(aGlow.y / ${CABLE_LIGHTS.shimmer.metres[0].toFixed(1)} - uSeconds * ${CABLE_LIGHTS.shimmer.pace[0].toFixed(2)} * 6.2832) * sin(position.y / ${CABLE_LIGHTS.shimmer.metres[1].toFixed(1)} + uSeconds * ${CABLE_LIGHTS.shimmer.pace[1].toFixed(2)} * 6.2832);
  float held = mix(mix(${CABLE_LIGHTS.shimmer.floor.toFixed(2)}, 1.0, wave * 0.5 + 0.5), 1.0, aGlow.z);
  vTone = aTone * held * min(1.0, max(size, 0.3) / ${CABLE_LIGHTS.pixels[0].toFixed(1)}) * pointSize(clamp(size, ${CABLE_LIGHTS.pixels[0].toFixed(1)}, ${CABLE_LIGHTS.pixels[1].toFixed(1)}));
  gl_Position = projectionMatrix * seen;
}`;

const FRAGMENT = `varying vec3 vTone;
uniform float uNight;
void main(){
  float away = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vTone * uNight * (1.0 - smoothstep(0.25, 1.0, away)), 1.0);
}`;

export function buildCableLights(track: Track): CableLightsView {
  const lights = planCableLights(), places: number[] = [], tones: number[] = [], glows: number[] = [];
  for (const { station, side, y, pearl } of lights) {
    const at = tileAt(track, { station, lateral: side * BRIDGE.cable.lateral, y, size: [1, 1, 1] }), kind = pearl ? CABLE_LIGHTS.pearl : CABLE_LIGHTS.lamp;
    places.push(at.x, at.y, at.z);
    tones.push(...kind.colour.map((part) => part * kind.gain));
    glows.push(kind.metres, station, pearl ? 1 : 0);
  }
  const geometry = new THREE.BufferGeometry(), uniforms = { uNight: { value: 0 }, uHeight: { value: 720 }, uSeconds: { value: 0 }, uPointScale: POINT_SCALE };
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('aTone', new THREE.Float32BufferAttribute(tones, 3));
  geometry.setAttribute('aGlow', new THREE.Float32BufferAttribute(glows, 3));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  points.frustumCulled = false;
  points.layers.enable(WATER_LAYER);
  return {
    points,
    update(night, seconds, tall) {
      uniforms.uNight.value = smoothstep(CABLE_LIGHTS.from, 1, night);
      uniforms.uHeight.value = tall;
      uniforms.uSeconds.value = seconds;
      points.visible = night > CABLE_LIGHTS.from;
    },
  };
}
