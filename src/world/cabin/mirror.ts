import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { glsl, pair, swap, vector } from './glsl.ts';

export const MIRROR = {
  tint: [0.8, 0.85, 0.88],
  most: { day: 1.25, night: 0.17 },
  soft: 0.72,
  rim: { dark: 0.42, metres: [0.0004, 0.0052] },
  least: 0.0001,
  hub: 8,
} as const;

const TAPS = [-1, 0, 1, 2] as const, LUMA = 'vec3(0.2126, 0.7152, 0.0722)';

export const mirrorShare = (away: number): number => Math.exp(-away * away / (2 * MIRROR.soft ** 2));

const shares = (name: string, axis: 'x' | 'y'): string => `vec4 ${name} = part.${axis} - vec4(${TAPS.map(glsl).join(', ')});
  ${name} = exp(${name} * ${name} * ${glsl(-1 / (2 * MIRROR.soft ** 2))});`;

export const MIRROR_DECLARE = `
varying float vMirrorRim;
varying vec3 vMirrorPlace;
uniform float uMirrorMost;
vec3 mirrorTap(ivec2 at, ivec2 last){
  vec3 seen = texelFetch(map, clamp(at, ivec2(0), last), 0).rgb;
  return seen / (1.0 + dot(seen, ${LUMA}) / uMirrorMost);
}
vec3 mirrorSeen(vec2 at){
  ivec2 size = textureSize(map, 0), last = size - 1;
  vec2 spot = at * vec2(size) - 0.5, home = floor(spot), part = spot - home;
  ivec2 near = ivec2(home);
  ${shares('across', 'x')}
  ${shares('down', 'y')}
  return (${TAPS.map((y) => `(${TAPS.map((x) => `mirrorTap(near + ivec2(${x}, ${y}), last) * across[ ${x + 1} ]`).join(' + ')}) * down[ ${y + 1} ]`).join('\n    + ')}) / (dot(across, vec4(1.0)) * dot(down, vec4(1.0)));
}`;

export const MIRROR_SURFACE = `
vec2 mirrorFall = vec2(dFdx(vMirrorRim), dFdy(vMirrorRim));
float mirrorEdge = (1.0 - vMirrorRim) / max(length(mirrorFall), ${glsl(MIRROR.least)}) * max(length(dFdx(vMirrorPlace)), length(dFdy(vMirrorPlace)));
diffuseColor.rgb *= mirrorSeen(vMapUv) * mix(${glsl(1 - MIRROR.rim.dark)}, 1.0, smoothstep(${pair(MIRROR.rim.metres)}, mirrorEdge));`;

export function rimOf(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: THREE.BufferAttribute | null): THREE.Float32BufferAttribute {
  const shared = new Map<number, number>(), count = index?.count ?? position.count;
  for (let i = 0; i < count; i++) {
    const at = index ? index.getX(i) : i;
    shared.set(at, (shared.get(at) ?? 0) + 1);
  }
  return new THREE.Float32BufferAttribute(Array.from({ length: position.count }, (_, at) => (shared.get(at) ?? 0) > MIRROR.hub ? 0 : 1), 1);
}

export class MirrorGlass {
  private readonly most: THREE.IUniform<number> = { value: MIRROR.most.day };
  readonly material: THREE.MeshBasicMaterial;

  constructor(map: THREE.Texture) {
    this.material = new THREE.MeshBasicMaterial({ name: 'MirrorGlass', map, color: new THREE.Color().setRGB(...MIRROR.tint), fog: false });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms['uMirrorMost'] = this.most;
      shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nattribute float aRim;\nvarying float vMirrorRim;\nvarying vec3 vMirrorPlace;'), '#include <begin_vertex>', '#include <begin_vertex>\nvMirrorRim = aRim;\nvMirrorPlace = position;');
      shader.fragmentShader = swap(swap(shader.fragmentShader, '#include <map_pars_fragment>', `#include <map_pars_fragment>${MIRROR_DECLARE}`), '#include <map_fragment>', MIRROR_SURFACE);
    };
    this.material.customProgramCacheKey = () => 'cabin-mirror';
  }

  fit(geometry: THREE.BufferGeometry): THREE.MeshBasicMaterial {
    geometry.setAttribute('aRim', rimOf(geometry.getAttribute('position'), geometry.getIndex()));
    return this.material;
  }

  setNight(night: number): void {
    this.most.value = lerp(MIRROR.most.day, MIRROR.most.night, night);
  }
}
