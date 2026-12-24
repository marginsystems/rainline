import * as THREE from 'three';

export interface ShaderSource {
  vertexShader: string;
  fragmentShader: string;
}

const FIRST_UV = 'vMapUv';
const VIEW_PLACE = 'varying vec3 vViewPosition;';
const SUN_PLACE = 'vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];';

export const PIXEL_PLACE = 'vViewPosition = vec3( ( uEye.zw - gl_FragCoord.xy ) * uEye.xy, 1.0 ) / gl_FragCoord.w;';
export const WORLD_PLACE = 'cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz';

export const sunPlaces = (place: string): string => `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
    vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * vec4( ${place} + ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz * directionalLightShadows[ i ].shadowNormalBias, 1.0 );
  }
  #pragma unroll_loop_end
#endif`;

function swap(source: string, target: string, next: string): string {
  if (!source.includes(target)) throw new Error(`the surface shader has no ${target}`);
  return source.replace(target, () => next);
}

function placeOf(texture: THREE.Texture): THREE.Matrix3 {
  if (texture.matrixAutoUpdate) texture.updateMatrix();
  return texture.matrix;
}

export function repeatedUvs({ map, normalMap, roughnessMap, metalnessMap, aoMap, emissiveMap }: THREE.MeshStandardMaterial): readonly string[] {
  if (!map) return [];
  const others = { vNormalMapUv: normalMap, vRoughnessMapUv: roughnessMap, vMetalnessMapUv: metalnessMap, vAoMapUv: aoMap, vEmissiveMapUv: emissiveMap };
  return Object.entries(others).flatMap(([name, texture]) => (texture && texture.channel === map.channel && placeOf(texture).equals(placeOf(map)) ? [name] : []));
}

export function shareUvs(shader: ShaderSource, names: readonly string[]): void {
  if (names.length === 0) return;
  const { uv_pars_vertex: sent, uv_pars_fragment: read } = THREE.ShaderChunk;
  shader.vertexShader = swap(shader.vertexShader, '#include <uv_pars_vertex>', names.reduce((chunk, name) => swap(chunk, `varying vec2 ${name};`, `vec2 ${name};`), sent));
  shader.fragmentShader = swap(shader.fragmentShader, '#include <uv_pars_fragment>', names.reduce((chunk, name) => swap(chunk, `varying vec2 ${name};`, `#define ${name} ${FIRST_UV}`), read));
}

export function sendUvOnce(material: THREE.MeshStandardMaterial): void {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shareUvs(shader, repeatedUvs(material));
  };
  material.customProgramCacheKey = () => [key(), ...repeatedUvs(material)].join('|');
}

export function eyeOf({ projectionMatrix: { elements: p } }: THREE.Camera, { x, y, z: wide, w: tall }: THREE.Vector4, into: THREE.Vector4): THREE.Vector4 {
  return into.set(2 / (wide * p[0]), 2 / (tall * p[5]), x + wide * (1 - p[8]) / 2, y + tall * (1 - p[9]) / 2);
}

export function keepViewPlace(shader: ShaderSource): void {
  shader.vertexShader = swap(shader.vertexShader, VIEW_PLACE, 'vec3 vViewPosition;');
  shader.fragmentShader = swap(shader.fragmentShader, VIEW_PLACE, 'uniform vec4 uEye;\nvec3 vViewPosition;');
}

export function keepSunPlace(shader: ShaderSource): void {
  const { shadowmap_pars_vertex: sent, shadowmap_pars_fragment: read } = THREE.ShaderChunk;
  shader.vertexShader = swap(shader.vertexShader, '#include <shadowmap_pars_vertex>', swap(sent, `varying ${SUN_PLACE}`, SUN_PLACE));
  shader.fragmentShader = swap(shader.fragmentShader, '#include <shadowmap_pars_fragment>', swap(read, `varying ${SUN_PLACE}`, `uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];\n${SUN_PLACE}`));
}
