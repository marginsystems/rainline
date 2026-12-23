import * as THREE from 'three';
import { fetchParcel } from '../../render/parcel.ts';
import { SHADOW_COVER } from '../../render/stable-shadows.ts';
import type { MirageUniforms } from './finish.ts';

export const PROBES = {
  file: 'mirage/coast/probes.bin',
  size: 192,
  half: 760,
  lift: 1.7,
  townLift: 8,
  ways: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
  range: 1.6,
  easeSeconds: 0.6,
} as const;

export function probeSpot(column: number, row: number): readonly [number, number] {
  const step = PROBES.half * 2 / PROBES.size;
  return [-PROBES.half + (column + 0.5) * step, -PROBES.half + (row + 0.5) * step];
}

export const probeBytes = (): number => PROBES.size * PROBES.size * PROBES.ways.length * 4;

export function probeTexture(values: Uint8Array<ArrayBuffer>): THREE.DataArrayTexture {
  if (values.byteLength !== probeBytes()) throw new Error(`${PROBES.file} has the wrong size`);
  const texture = new THREE.DataArrayTexture(values, PROBES.size, PROBES.size, PROBES.ways.length);
  texture.format = THREE.RGBAFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function blankProbes(): THREE.DataArrayTexture {
  const texture = new THREE.DataArrayTexture(new Uint8Array(PROBES.ways.length * 4).fill(128), 1, 1, PROBES.ways.length);
  texture.needsUpdate = true;
  return texture;
}

export interface ProbeLight {
  update(seconds: number): void;
}

export function loadProbes(shared: MirageUniforms): ProbeLight {
  let readyAt = Infinity;
  void fetchParcel(PROBES.file).then((bytes) => {
    shared.tProbe.value = probeTexture(new Uint8Array(bytes));
    readyAt = 0;
  }).catch(console.error);
  return {
    update(seconds) {
      if (readyAt === Infinity) return;
      if (readyAt === 0) readyAt = seconds;
      shared.uProbed.value = Math.min(1, (seconds - readyAt) / PROBES.easeSeconds);
    },
  };
}

export const PROBE_PARS = `uniform highp sampler2DArray tProbe; uniform float uProbed; uniform vec3 uProbeTint;
vec2 probePlace(vec3 place){ return place.xz / ${(PROBES.half * 2).toFixed(1)} + 0.5; }
vec3 probeLight(vec3 place, vec3 way){
  vec2 at = probePlace(place);
  vec3 share = way * way, east = texture(tProbe, vec3(at, way.x > 0.0 ? 0.0 : 1.0)).rgb, up = texture(tProbe, vec3(at, way.y > 0.0 ? 2.0 : 3.0)).rgb, north = texture(tProbe, vec3(at, way.z > 0.0 ? 4.0 : 5.0)).rgb;
  return (east * east * share.x + up * up * share.y + north * north * share.z) * ${PROBES.range.toFixed(2)};
}
float probeSun(vec3 place, float dusk){
  vec2 at = probePlace(place);
  return mix(texture(tProbe, vec3(at, 0.0)).a, texture(tProbe, vec3(at, 1.0)).a, dusk);
}`;

export const probeLights = (open: number, leafy: boolean): string => `float probed = uProbed * (1.0 - uTurn), probeCast = 0.0;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
  probeCast = receiveShadow ? ${SHADOW_COVER}(vDirectionalShadowCoord[0]) : 0.0;
#endif
vec3 probeWay = normalize((vec4(normal, 0.0) * viewMatrix).xyz), probeRise = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);
vec3 probeSpot = vMirage + probeRise * 3.0;
vec3 probeGlow = probeLight(probeSpot, probeWay) * uProbeTint;
float probeShade = mix(probeSun(probeSpot, uDusk), 1.0, ${open.toFixed(2)}), probeSeen = mix(1.0, probeShade, probed * (1.0 - probeCast));
reflectedLight.directDiffuse *= probeSeen;
reflectedLight.directSpecular *= probeSeen;
${leafy ? 'totalEmissiveRadiance *= mix(1.0, probeShade, probed);' : ''}
#if defined( RE_IndirectDiffuse )
  irradiance = mix(irradiance, probeGlow * PI, probed);
  iblIrradiance *= 1.0 - probed;
#endif
#if defined( RE_IndirectSpecular )
  radiance *= mix(1.0, clamp(dot(probeGlow, vec3(0.5, 0.9, 0.3)), 0.1, 1.0), probed);
#endif`;
