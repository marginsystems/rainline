import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { coarseLocator, groundAt, inHeadland, LAND, layeredNoise, overWater } from './ground-plan.ts';
import type { Triple } from './solid.ts';

export const GLIMMER = {
  lamps: 1500,
  shoreEvery: 24,
  reach: [64, 330],
  lift: 5.5,
  tones: [[1, 0.6, 0.26], [1, 0.72, 0.42], [1, 0.86, 0.66]],
  gain: 1.5,
  metres: 1.3,
  least: 1.5,
  most: 9,
} as const;

export interface GlimmerView {
  readonly points: THREE.Points;
  update(night: number): void;
}

export function planGlimmer(track: Track): { readonly places: Triple[]; readonly tones: number[] } {
  const random = seededRandom(303), locate = coarseLocator(track), places: Triple[] = [], tones: number[] = [];
  const put = (x: number, y: number, z: number): void => {
    places.push([x, y + GLIMMER.lift, z]);
    tones.push(Math.floor(random() * GLIMMER.tones.length));
  };
  for (let attempt = 0; attempt < GLIMMER.lamps * 8 && places.length < GLIMMER.lamps; attempt++) {
    const x = between(random, -760, 820), z = between(random, -560, 560), at = locate(x, z);
    if (at.lateral < GLIMMER.reach[0] || at.lateral > GLIMMER.reach[1] || overWater(at.station) > 0.02 || inHeadland(at.station)) continue;
    const y = groundAt(at, x, z);
    if (y < LAND.seaLevel + 1 || layeredNoise(x * 0.012, z * 0.012, 2) < 0.36 || Math.abs(Math.sin(y * 0.33 + x * 0.004)) > 0.5) continue;
    put(x, y, z);
  }
  for (const sample of track.samples) {
    if (Math.round(sample.s) % GLIMMER.shoreEvery !== 0 || overWater(sample.s) > 0.02 || inHeadland(sample.s) || (sample.s > 640 && sample.s < 1290)) continue;
    put(sample.x + sample.nx * 13.4, 0, sample.z + sample.nz * 13.4);
  }
  return { places, tones };
}

const VERTEX = `attribute vec3 aTone;
varying vec3 vTone;
varying float vFade;
uniform float uHeight;
void main(){
  vTone = aTone;
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  float size = ${GLIMMER.metres.toFixed(2)} * uHeight * projectionMatrix[1][1] * 0.5 / max(-seen.z, 0.1);
  gl_PointSize = clamp(size, ${GLIMMER.least.toFixed(1)}, ${GLIMMER.most.toFixed(1)});
  vFade = min(1.0, max(size, 0.32) / ${GLIMMER.least.toFixed(1)}) * smoothstep(14.0, 60.0, -seen.z);
  gl_Position = projectionMatrix * seen;
}`;

const FRAGMENT = `varying vec3 vTone;
varying float vFade;
uniform float uNight;
void main(){
  float away = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vTone * ${GLIMMER.gain.toFixed(2)} * vFade * uNight * (1.0 - smoothstep(0.35, 1.0, away)), 1.0);
}`;

export function buildGlimmer(track: Track, height: () => number): GlimmerView {
  const plan = planGlimmer(track), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(plan.places.flat(), 3));
  geometry.setAttribute('aTone', new THREE.Float32BufferAttribute(plan.tones.flatMap((tone) => [...(GLIMMER.tones[tone] ?? GLIMMER.tones[0])]), 3));
  const uniforms = { uNight: { value: 0 }, uHeight: { value: 720 } };
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  points.frustumCulled = false;
  points.layers.set(UNREFLECTED_LAYER);
  points.layers.enable(WATER_LAYER);
  return {
    points,
    update(night) {
      uniforms.uNight.value = smoothstep(0.55, 1, night);
      uniforms.uHeight.value = height();
      points.visible = night > 0.55;
    },
  };
}
