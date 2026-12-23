import * as THREE from 'three';

export const ROAD_DUST = {
  colour: [0.215, 0.184, 0.146],
  lowMetres: 0.3,
  highMetres: 1.55,
  most: 0.52,
  streaks: 0.4,
  roughness: 0.9,
} as const;

const glsl = (value: number): string => value.toFixed(4);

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
float roadDust() {
  float streak = 0.5 + 0.5 * sin(vDusty.z * 8.3 + 1.7 * sin(vDusty.y * 21.0)) * sin(vDusty.x * 11.3 + vDusty.y * 6.1);
  return (1.0 - smoothstep(${glsl(ROAD_DUST.lowMetres)}, ${glsl(ROAD_DUST.highMetres)}, vDusty.y)) * ${glsl(ROAD_DUST.most)} * (1.0 - ${glsl(ROAD_DUST.streaks)} * streak);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${ROAD_DUST.colour.map(glsl).join(', ')}), roadDust());`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, ${glsl(ROAD_DUST.roughness)}, roadDust());`);
  };
  material.customProgramCacheKey = () => `${key()}|dust`;
}
