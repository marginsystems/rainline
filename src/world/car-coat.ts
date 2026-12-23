import * as THREE from 'three';
import { sendUvOnce } from '../render/lean-vertices.ts';

export const COAT = {
  mirror: 0.09,
  graze: 0.62,
  baseGraze: 0.8,
  lamp: { from: [0.46, 0.8, -1.98], to: [0.88, 0.8, -1.8], colour: [1, 0.05, 0.022], strength: 0.05, soft: 0.012 },
  brakeGain: 2.6,
  dayShare: 0.25,
  street: { height: 6.2, side: 4.6, spacing: 26, reach: 2.6, width: 0.9, colour: [1, 0.74, 0.46], strength: 2.2 },
  road: { tint: [1, 0.94, 0.86], share: 0.16, matte: 0.35, shadow: [0.95, 2.1], edge: [-0.15, 0.75], spread: 1.6, slope: 0.15, sag: 0.6, cave: [0.08, 0.6] },
  tucked: { ahead: [-0.1, 0.2], flat: [0.8, 0.97], raised: [0.4, 0.7], open: [0, 0.35] },
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const vec3 = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;

export interface CoatUniforms {
  readonly uCarNight: THREE.IUniform<number>;
  readonly uCarBrake: THREE.IUniform<number>;
  readonly uCarTravel: THREE.IUniform<number>;
  readonly uCarLampFrom: THREE.IUniform<THREE.Vector3>;
  readonly uCarLampTo: THREE.IUniform<THREE.Vector3>;
}

export interface LampLine {
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
}

export const createCoatUniforms = ({ from, to }: LampLine = COAT.lamp): CoatUniforms => ({
  uCarNight: { value: 0 }, uCarBrake: { value: 0 }, uCarTravel: { value: 0 }, uCarLampFrom: { value: new THREE.Vector3(...from) }, uCarLampTo: { value: new THREE.Vector3(...to) },
});

const SUN = 'getDirectionalLightInfo( directionalLight, directLight );';
const LAMPS = ['getPointLightInfo( pointLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight );'] as const;

const VERTEX_DECLARE = `
attribute vec3 aRest;
attribute float _ao;
varying vec3 vRest;
varying vec3 vRestNormal;
varying vec3 vRestView;
varying vec3 vAhead;
varying float vShade;`;

const VERTEX_BODY = `
vRest = aRest;
vRestNormal = normal;
vShade = _ao;
vRestView = (cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz) * mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz));
vAhead = normalize(mat3(modelMatrix)[2]);`;

const FRAGMENT_DECLARE = `
varying vec3 vRest;
varying vec3 vRestNormal;
varying vec3 vRestView;
varying vec3 vAhead;
varying float vShade;
uniform float uCarNight;
uniform float uCarBrake;
uniform float uCarTravel;
uniform vec3 uCarLampFrom;
uniform vec3 uCarLampTo;
vec3 lampSpill(vec3 p, vec3 way){
  vec3 here = vec3(abs(p.x), p.yz), facing = vec3(way.x * sign(p.x), way.yz);
  vec3 along = uCarLampTo - uCarLampFrom;
  vec3 gap = uCarLampFrom + along * clamp(dot(here - uCarLampFrom, along) / dot(along, along), 0.0, 1.0) - here;
  float reach = dot(gap, gap);
  float share = max(dot(facing, gap) / sqrt(reach + 0.0001) * 0.8 + 0.2, 0.0);
  return ${vec3(COAT.lamp.colour)} * ${glsl(COAT.lamp.strength)} * share / (reach + ${glsl(COAT.lamp.soft)}) * (1.0 + uCarBrake * ${glsl(COAT.brakeGain)}) * mix(${glsl(COAT.dayShare)}, 1.0, uCarNight);
}
vec3 streetLamps(vec3 p, vec3 bounce){
  if (uCarNight <= 0.0 || bounce.y <= 0.03) return vec3(0.0);
  vec3 hit = p + bounce * ((${glsl(COAT.street.height)} - p.y) / bounce.y);
  float along = (fract((hit.z + uCarTravel) / ${glsl(COAT.street.spacing)}) - 0.5) * ${glsl(COAT.street.spacing)} / ${glsl(COAT.street.reach)};
  float over = (abs(hit.x) - ${glsl(COAT.street.side)}) / ${glsl(COAT.street.width)};
  return ${vec3(COAT.street.colour)} * ${glsl(COAT.street.strength)} * uCarNight * exp(-along * along - over * over);
}
float tuckedFloor(float from, float to){ return smoothstep(from, to, normalize(vRestNormal).y); }
float tuckedLight(vec3 way, float under){
  float ahead = dot(way, mat3(viewMatrix) * vAhead), open = smoothstep(${COAT.tucked.open.map(glsl).join(', ')}, -ahead - dot(way, viewMatrix[1].xyz));
  return (1.0 - smoothstep(${COAT.tucked.ahead.map(glsl).join(', ')}, ahead)) * mix(1.0, open, under);
}
float sunlitRoad(vec3 p, vec3 way){
  vec2 beyond = abs(p.xz + way.xz * (max(p.y, 0.0) / max(-way.y, ${glsl(COAT.road.slope)}))) - vec2(${COAT.road.shadow.map(glsl).join(', ')});
  return clamp(0.5 - way.y * ${glsl(COAT.road.spread)}, 0.0, 1.0) * smoothstep(${COAT.road.edge.map(glsl).join(', ')}, max(beyond.x, beyond.y));
}`;

function swap(source: string, target: string, next: string): string {
  if (!source.includes(target)) throw new Error(`the car shader has no ${target}`);
  return source.replace(target, next);
}

export function tuckedLights(chunk: string, tucked: 'behind' | 'under'): string {
  const lights = tucked === 'under' ? [SUN, ...LAMPS] : [SUN], under = tucked === 'under' ? `tuckedFloor( ${COAT.tucked.raised.map(glsl).join(', ')} )` : '0.0';
  return lights.reduce((next, light) => swap(next, light, `${light}\n\t\tdirectLight.color *= tuckedLight( directLight.direction, ${under} );`), chunk);
}

export function coatLights(chunk: string, tucked?: Dressing['tucked']): string {
  const sky = tucked === 'under' ? ` * (1.0 - tuckedFloor(${COAT.tucked.flat.map(glsl).join(', ')}))` : '';
  return `${swap(chunk, 'geometryClearcoatNormal, material.clearcoatRoughness )', `geometryClearcoatNormal, max( ${glsl(COAT.mirror)}, geometryRoughness ) )`)}
float bodyFacing = max(dot(geometryNormal, geometryViewDir), 0.0);
float bodySheen = clamp(pow(max(bodyFacing + vShade, 0.0), exp2(-16.0 * material.roughness - 1.0)) - 1.0 + vShade, 0.0, 1.0);
vec3 bodyWay = normalize(vRestNormal), bodyMirror = reflect(-normalize(vRestView), bodyWay);
vec3 bodyLamps = streetLamps(vRest, bodyMirror) * vShade, bodyRoad = vec3(0.0);
#if NUM_DIR_LIGHTS > 0
  bodyRoad = ${vec3(COAT.road.tint)} * ${glsl(COAT.road.share)} * (1.0 - uCarNight) * smoothstep(${COAT.road.cave.map(glsl).join(', ')}, vShade) * dot(directionalLights[0].color, vec3(0.2126, 0.7152, 0.0722));
#endif
#if defined( RE_IndirectDiffuse )
  irradiance *= vShade;
  iblIrradiance *= vShade;
  irradiance += max(bodyRoad * PI * ${glsl(COAT.road.matte)} * (0.5 - 0.5 * bodyWay.y) * sunlitRoad(vRest, normalize(bodyWay - vec3(0.0, ${glsl(COAT.road.sag)}, 0.0))) - irradiance - iblIrradiance, vec3(0.0));
#endif
bodyRoad *= sunlitRoad(vRest, bodyMirror);
#if defined( RE_IndirectSpecular )
  radiance = max(radiance * bodySheen + bodyLamps, bodyRoad * mix(1.0, ${glsl(COAT.road.matte)}, material.metalness))${sky};
  #ifdef USE_CLEARCOAT
    clearcoatRadiance = max(clearcoatRadiance * bodySheen + bodyLamps, bodyRoad)${sky};
  #endif
#endif`;
}

export function coatVertex(source: string, vertex: Dressing['vertex'] = { declare: '', body: '' }): string {
  return swap(swap(source, '#include <common>', `#include <common>\n${VERTEX_DECLARE}\n${vertex.declare}`), '#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}\n${vertex.body}`);
}

export function coatFragment(source: string, { declare, surface, spill, tucked, finish }: Dressing): string {
  let next = swap(source, '#include <common>', `#include <common>\n${FRAGMENT_DECLARE}\n${declare}`);
  next = swap(next, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${surface}${spill ? '\ntotalEmissiveRadiance += diffuseColor.rgb * lampSpill(vRest, normalize(vRestNormal)) * vShade;' : ''}`);
  next = swap(next, '#include <lights_physical_fragment>', `#include <lights_physical_fragment>
material.specularF90 *= ${glsl(COAT.baseGraze)};
#ifdef USE_CLEARCOAT
  material.clearcoatF90 = ${glsl(COAT.graze)};
#endif`);
  if (finish) next = swap(next, '#include <opaque_fragment>', `#include <opaque_fragment>\n${finish}`);
  if (tucked) next = swap(next, '#include <lights_fragment_begin>', tuckedLights(THREE.ShaderChunk.lights_fragment_begin, tucked));
  return swap(next, '#include <lights_fragment_maps>', coatLights(THREE.ShaderChunk.lights_fragment_maps, tucked));
}

export interface Dressing {
  readonly key: string;
  readonly declare: string;
  readonly surface: string;
  readonly uniforms: Readonly<Record<string, THREE.IUniform>>;
  readonly spill: boolean;
  readonly tucked?: 'behind' | 'under';
  readonly finish?: string;
  readonly vertex?: { readonly declare: string; readonly body: string };
}

export const BARE: Dressing = { key: 'bare', declare: '', surface: '', uniforms: {}, spill: true };

export function coat(material: THREE.MeshStandardMaterial, shared: CoatUniforms, dressing: Dressing): void {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    Object.assign(shader.uniforms, shared, dressing.uniforms);
    shader.vertexShader = coatVertex(shader.vertexShader, dressing.vertex);
    shader.fragmentShader = coatFragment(shader.fragmentShader, dressing);
  };
  material.customProgramCacheKey = () => `${key()}|coat-${dressing.key}`;
  sendUvOnce(material);
}

export function restBody(body: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const found = new Set<THREE.MeshStandardMaterial>();
  body.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const geometry: THREE.BufferGeometry = child.geometry, position = geometry.getAttribute('position');
    if (!(position instanceof THREE.BufferAttribute)) return;
    geometry.setAttribute('aRest', position.clone());
    if (!geometry.hasAttribute('_ao')) geometry.setAttribute('_ao', new THREE.BufferAttribute(new Uint8Array(position.count).fill(255), 1, true));
    for (const material of [child.material].flat()) if (material instanceof THREE.MeshStandardMaterial) found.add(material);
  });
  return [...found];
}
