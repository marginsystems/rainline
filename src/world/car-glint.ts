import type * as THREE from 'three';

export const GLINT = { open: 1e6, least: 0.01 } as const;

const TARGET = '#include <lights_fragment_end>';

export const glintCeilingOf = (ceiling: number | null): number => Math.max(ceiling ?? GLINT.open, GLINT.least);

export const softened = (light: number, ceiling: number): number => light / (1 + light / ceiling);

export function glintShader(source: string): string {
  if (!source.includes(TARGET)) throw new Error('the car paint shader no longer sums its lights the known way');
  return source.replace('#include <common>', '#include <common>\nuniform float uGlintCeiling;\nuniform float uGlintLacquer;').replace(TARGET, `${TARGET}
reflectedLight.directSpecular /= 1.0 + dot(reflectedLight.directSpecular, vec3(0.2126, 0.7152, 0.0722)) / uGlintCeiling;
#ifdef USE_CLEARCOAT
clearcoatSpecularDirect /= 1.0 + dot(clearcoatSpecularDirect, vec3(0.2126, 0.7152, 0.0722)) / (uGlintCeiling * uGlintLacquer);
#endif`);
}

export function softenGlints(materials: readonly THREE.MeshStandardMaterial[]): (ceiling: number | null, lacquer?: number) => void {
  const uniform: THREE.IUniform<number> = { value: GLINT.open }, lacquered: THREE.IUniform<number> = { value: 1 };
  for (const material of materials) {
    const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      shader.uniforms['uGlintCeiling'] = uniform;
      shader.uniforms['uGlintLacquer'] = lacquered;
      shader.fragmentShader = glintShader(shader.fragmentShader);
    };
    material.customProgramCacheKey = () => `${key()}|glint`;
  }
  return (ceiling, lacquer = 1) => {
    uniform.value = glintCeilingOf(ceiling);
    lacquered.value = lacquer;
  };
}
