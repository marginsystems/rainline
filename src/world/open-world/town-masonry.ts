import * as THREE from 'three';
import { surfaceMaps } from '../surfaces.ts';

export const MASONRY_TILE = { stucco: 4, brick: 1.4 } as const;

const CLADDING = { tileMetres: 2.6, roughness: 0.86 } as const;

export function townMasonry(tileMetres: number = CLADDING.tileMetres, finish: 'facade' | 'stucco' | 'brick' = 'facade'): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ ...surfaceMaps(finish), roughness: CLADDING.roughness });
  const colour = finish === 'stucco'
    ? 'diffuseColor.rgb = instancePaint * (0.65 + 1.7 * dot(sampledDiffuseColor.rgb, vec3(0.213, 0.715, 0.072)));'
    : finish === 'brick' ? 'diffuseColor.rgb = mix(diffuseColor.rgb, sampledDiffuseColor.rgb, 0.65) * 1.25;'
      : 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.93, 0.89), 0.36) * 1.18;';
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
      .replace('#include <color_fragment>', `#include <color_fragment>
#ifdef USE_MAP
  vec3 instancePaint = diffuseColor.rgb / max(sampledDiffuseColor.rgb, vec3(0.001));
  ${colour}
#endif
vec2 street = vWallWorld.xz;
float damp = 0.5 + 0.5 * sin(dot(street, vec2(0.71, 0.47)) + 1.7 * sin(dot(street, vec2(0.17, 0.31))));
float splash = 1.0 - smoothstep(0.15, mix(0.48, 1.12, damp), vWallWorld.y);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.69, 0.65, 0.59), splash);`);
  };
  return material;
}
