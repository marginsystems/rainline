import * as THREE from 'three';

export const ROAD_DUST = {
  colour: [0.19, 0.163, 0.13],
  lowMetres: 0.24,
  highMetres: 0.98,
  most: 0.34,
  clouds: 0.21,
  share: { even: 0.4, broad: 0.4, fine: 0.2, finer: 3.7, aside: 5.1 },
  roughness: 0.88,
} as const;

const glsl = (value: number): string => value.toFixed(4);
const { even, broad, fine, finer, aside } = ROAD_DUST.share;

export function dustPaint(material: THREE.MeshStandardMaterial): void {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDusty;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDusty = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vDusty;
float dustHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float dustCloud(vec2 p){
  vec2 cell = floor(p), at = fract(p);
  at = at * at * (3.0 - 2.0 * at);
  return mix(mix(dustHash(cell), dustHash(cell + vec2(1.0, 0.0)), at.x), mix(dustHash(cell + vec2(0.0, 1.0)), dustHash(cell + 1.0), at.x), at.y);
}
float roadDust() {
  vec2 across = vec2(vDusty.z + vDusty.x, vDusty.y) / ${glsl(ROAD_DUST.clouds)};
  return (1.0 - smoothstep(${glsl(ROAD_DUST.lowMetres)}, ${glsl(ROAD_DUST.highMetres)}, vDusty.y)) * ${glsl(ROAD_DUST.most)} * (${glsl(even)} + ${glsl(broad)} * dustCloud(across) + ${glsl(fine)} * dustCloud(across * ${glsl(finer)} + ${glsl(aside)}));
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${ROAD_DUST.colour.map(glsl).join(', ')}), roadDust());`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, ${glsl(ROAD_DUST.roughness)}, roadDust());`);
  };
  material.customProgramCacheKey = () => `${key()}|dust`;
}
