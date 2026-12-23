import * as THREE from 'three';
import { glsl, swap } from './glsl.ts';
import { SHADOW_ASIDE } from './light.ts';
import { isKind, LOOK_DECLARE } from './trim.ts';

export const BONNET = { coat: 1, coatRough: 0.045, paintRough: 0.3, relief: 0 } as const;

export interface BonnetPaint {
  readonly colour: number;
  readonly metalness: number;
  readonly roughness: number;
}

export interface BonnetUniforms {
  readonly uPaint: THREE.IUniform<THREE.Color>;
  readonly uSheen: THREE.IUniform<THREE.Vector2>;
}

const PLACE = `
vTone = _tint.rgb * _tint.rgb;
vFinish = vec4(_look.rg, ${glsl(BONNET.relief)}, ${isKind('paint')} ? 1.0 : 0.0);`;

const DECLARE = `
uniform vec3 uPaint;
uniform vec2 uSheen;
varying vec3 vTone;
varying vec4 vFinish;`;

export function bonnetVertex(source: string): string {
  return swap(swap(source, '#include <common>', `#include <common>${LOOK_DECLARE}`), '#include <shadowmap_vertex>', `#include <shadowmap_vertex>${SHADOW_ASIDE}${PLACE}`);
}

export function bonnetFragment(source: string): string {
  let next = swap(source, '#include <common>', `#include <common>${DECLARE}`);
  next = swap(next, '#include <color_fragment>', 'diffuseColor.rgb = mix(vTone, uPaint, vFinish.w);');
  next = swap(next, '#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vFinish.x, uSheen.y, vFinish.w);');
  next = swap(next, '#include <metalnessmap_fragment>', 'float metalnessFactor = mix(vFinish.y, uSheen.x, vFinish.w);');
  return swap(next, '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= vFinish.w;');
}

export class Bonnet {
  readonly material = new THREE.MeshPhysicalMaterial({ name: 'Bonnet', clearcoat: BONNET.coat, clearcoatRoughness: BONNET.coatRough, side: THREE.DoubleSide, fog: false });
  readonly uniforms: BonnetUniforms = { uPaint: { value: new THREE.Color() }, uSheen: { value: new THREE.Vector2(0, 1) } };

  constructor() {
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = bonnetVertex(shader.vertexShader);
      shader.fragmentShader = bonnetFragment(shader.fragmentShader);
    };
    this.material.customProgramCacheKey = () => 'cabin-bonnet';
  }

  spray({ colour, metalness, roughness }: BonnetPaint): void {
    this.uniforms.uPaint.value.setHex(colour);
    this.uniforms.uSheen.value.set(metalness, Math.max(roughness, BONNET.paintRough));
  }
}
