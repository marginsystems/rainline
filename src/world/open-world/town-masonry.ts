import * as THREE from 'three';
import { surfaceMaps } from '../surfaces.ts';

const CLADDING = { tileMetres: 2.6, roughness: 0.86 } as const;

export function townMasonry(tileMetres: number = CLADDING.tileMetres, finish: 'facade' | 'stucco' | 'brick' = 'facade'): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ ...surfaceMaps(finish), roughness: CLADDING.roughness });
  material.customProgramCacheKey = () => `malibu-building-wall-${finish}-${tileMetres}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWallWorld;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 wallPos = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  wallPos = instanceMatrix * wallPos;
#endif
vWallWorld = (modelMatrix * wallPos).xyz;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_INSTANCING
  mat4 wallModel = modelMatrix * instanceMatrix;
  vec3 world = (wallModel * vec4(position, 1.0)).xyz;
  vec3 axis = normalize(mat3(wallModel) * normal);
  vec2 courses = abs(axis.y) > 0.5 ? vec2(world.x, -world.z * sign(axis.y))
    : vec2(abs(axis.x) > 0.5 ? -world.z * sign(axis.x) : world.x * sign(axis.z), world.y);
  courses /= ${tileMetres.toFixed(3)};
  #ifdef USE_MAP
    vMapUv = courses;
  #endif
  #ifdef USE_NORMALMAP
    vNormalMapUv = courses;
  #endif
  #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv = courses;
  #endif
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWallWorld;')
      .replace('#include <map_fragment>', `#include <map_fragment>
${finish === 'facade' ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.93, 0.89), 0.36) * 1.18;' : 'diffuseColor.rgb = mix(diffuseColor.rgb, sampledDiffuseColor.rgb, 0.52);'}
float groundAo = mix(0.78, 1.0, smoothstep(0.0, 2.2, vWallWorld.y));
float band = 0.96 + 0.04 * sin(vWallWorld.y * 1.9);
diffuseColor.rgb *= groundAo * band;`);
  };
  return material;
}
