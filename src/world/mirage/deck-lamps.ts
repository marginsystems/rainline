import * as THREE from 'three';
import { POINT_GLSL, POINT_SCALE } from '../../render/point-size.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import type { DeckClock } from './deck-skin.ts';
import { glslNumber as n } from './glsl.ts';
import type { Triple } from './solid.ts';

export const DECK_LAMPS = { pixels: [1.4, 46], core: 0.18, halo: { fall: 5.2, share: 0.32 }, wakes: 7, flash: 0.5, day: 0.35, tall: 720, nearer: [0.55, 0.25], far: [18, 110] } as const;

export interface DeckLamp {
  readonly at: Triple;
  readonly colour: Triple;
  readonly metres: number;
  readonly lock: number;
  readonly beat?: number;
  readonly section?: number;
  readonly beam?: number;
}

export interface DeckLamps {
  readonly points: THREE.Points;
  update(night: number, seconds: number, tall: number): void;
  carry(by: (section: number, spot: THREE.Vector3) => boolean): void;
}

const { pixels, core, halo, wakes, flash, day, nearer, far } = DECK_LAMPS;

const VERTEX = `attribute vec3 aTone;
attribute vec4 aGlow;
varying vec3 vTone;
uniform float uTall;
uniform float uSeconds;
uniform float uStation;
${POINT_GLSL}
void main(){
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  float size = aGlow.x * uTall * projectionMatrix[1][1] * 0.5 / max(-seen.z, 0.1);
  float beat = aGlow.z < 0.0 ? 1.0 : smoothstep(0.35, 0.62, 0.5 + 0.5 * sin((uSeconds / ${n(flash)} + aGlow.z) * 6.2832));
  vTone = aTone * beat * smoothstep(aGlow.y, aGlow.y + ${n(wakes)}, uStation) * min(1.0, size / ${n(pixels[0])}) * pointSize(clamp(size, ${pixels.map(n).join(', ')}));
  float away = length(seen.xyz);
  vTone *= mix(1.0, aGlow.w, smoothstep(${far.map(n).join(', ')}, away));
  gl_Position = projectionMatrix * vec4(seen.xyz * (1.0 - min(${n(nearer[0])} / max(away, 0.1), ${n(nearer[1])})), 1.0);
}`;

const FRAGMENT = `varying vec3 vTone;
uniform float uNight;
void main(){
  float away = length(gl_PointCoord - 0.5) * 2.0;
  float glow = (1.0 - smoothstep(0.0, ${n(core)}, away)) + exp(-away * ${n(halo.fall)}) * ${n(halo.share)};
  gl_FragColor = vec4(vTone * mix(${n(day)}, 1.0, uNight) * glow * (1.0 - smoothstep(0.7, 1.0, away)), 1.0);
}`;

export function buildDeckLamps(lamps: readonly DeckLamp[], clock: DeckClock): DeckLamps {
  const geometry = new THREE.BufferGeometry(), uniforms = { uNight: { value: 0 }, uTall: { value: Number(DECK_LAMPS.tall) }, uSeconds: { value: 0 }, uPointScale: POINT_SCALE, ...clock };
  const place = new THREE.Float32BufferAttribute(lamps.flatMap(({ at }) => [...at]), 3), spot = new THREE.Vector3();
  let carried = false;
  geometry.setAttribute('position', place);
  geometry.setAttribute('aTone', new THREE.Float32BufferAttribute(lamps.flatMap(({ colour }) => [...colour]), 3));
  geometry.setAttribute('aGlow', new THREE.Float32BufferAttribute(lamps.flatMap(({ metres, lock, beat = -1, beam = 1 }) => [metres, lock, beat, beam]), 4));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  points.frustumCulled = false;
  points.layers.set(UNREFLECTED_LAYER);
  points.layers.enable(WATER_LAYER);
  return {
    points,
    update(night, seconds, tall) {
      uniforms.uNight.value = night;
      uniforms.uSeconds.value = seconds;
      uniforms.uTall.value = tall;
      points.visible = clock.uStation.value > 0;
    },
    carry(by) {
      let moved = false;
      lamps.forEach(({ at, section }, i) => {
        if (section === undefined) return;
        if (by(section, spot.set(...at))) moved = true;
        place.setXYZ(i, spot.x, spot.y, spot.z);
      });
      if (moved || carried) place.needsUpdate = true;
      carried = moved;
    },
  };
}
