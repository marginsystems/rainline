import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { roadLift } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { POINT_GLSL, POINT_SCALE } from '../../render/point-size.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { coarseLocator, inHeadland, LAND, layeredNoise, overWater } from './ground-plan.ts';
import type { Triple } from './solid.ts';

export const GLIMMER = {
  lamps: 1500,
  tries: 60,
  within: [820, 560],
  quarters: { scale: 0.012, least: 0.36 },
  lanes: { climb: 0.33, along: 0.004, share: 0.5 },
  bare: [640, 1290],
  shoreEvery: 24,
  kerb: 13.4,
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

export function planGlimmer(track: Track, land: ArrayLike<number>): { readonly places: Triple[]; readonly tones: number[] } {
  const random = seededRandom(303), locate = coarseLocator(track), places: Triple[] = [], tones: number[] = [], { within, quarters, lanes, reach, bare } = GLIMMER;
  const put = (x: number, y: number, z: number): void => {
    places.push([x, y + GLIMMER.lift, z]);
    tones.push(Math.floor(random() * GLIMMER.tones.length));
  };
  for (let attempt = 0; attempt < GLIMMER.lamps * GLIMMER.tries && places.length < GLIMMER.lamps; attempt++) {
    const corner = Math.floor(random() * land.length / 3) * 3, x = land[corner] ?? 0, y = land[corner + 1] ?? 0, z = land[corner + 2] ?? 0;
    if (Math.abs(x) > within[0] || Math.abs(z) > within[1] || y < LAND.seaLevel + 1 || Math.abs(Math.sin(y * lanes.climb + x * lanes.along)) > lanes.share || layeredNoise(x * quarters.scale, z * quarters.scale, 2) < quarters.least) continue;
    const at = locate(x, z);
    if (at.lateral > reach[0] && at.lateral < reach[1] && overWater(at.station) < 0.02 && !inHeadland(at.station)) put(x, y, z);
  }
  for (const sample of track.samples) {
    if (Math.round(sample.s) % GLIMMER.shoreEvery !== 0 || overWater(sample.s) > 0.02 || inHeadland(sample.s) || (sample.s > bare[0] && sample.s < bare[1])) continue;
    put(sample.x + sample.nx * GLIMMER.kerb, roadLift(sample.s), sample.z + sample.nz * GLIMMER.kerb);
  }
  return { places, tones };
}

const VERTEX = `attribute vec3 aTone;
varying vec3 vTone;
varying float vFade;
uniform float uHeight;
${POINT_GLSL}
void main(){
  vTone = aTone;
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  float size = ${GLIMMER.metres.toFixed(2)} * uHeight * projectionMatrix[1][1] * 0.5 / max(-seen.z, 0.1);
  vFade = min(1.0, max(size, 0.32) / ${GLIMMER.least.toFixed(1)}) * smoothstep(14.0, 60.0, -seen.z) * pointSize(clamp(size, ${GLIMMER.least.toFixed(1)}, ${GLIMMER.most.toFixed(1)}));
  gl_Position = projectionMatrix * seen;
}`;

const FRAGMENT = `varying vec3 vTone;
varying float vFade;
uniform float uNight;
void main(){
  float away = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vTone * ${GLIMMER.gain.toFixed(2)} * vFade * uNight * (1.0 - smoothstep(0.35, 1.0, away)), 1.0);
}`;

export function buildGlimmer(track: Track, land: THREE.BufferGeometry, height: () => number): GlimmerView {
  const plan = planGlimmer(track, land.getAttribute('position').array), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(plan.places.flat(), 3));
  geometry.setAttribute('aTone', new THREE.Float32BufferAttribute(plan.tones.flatMap((tone) => [...(GLIMMER.tones[tone] ?? GLIMMER.tones[0])]), 3));
  const uniforms = { uNight: { value: 0 }, uHeight: { value: 720 }, uPointScale: POINT_SCALE };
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
