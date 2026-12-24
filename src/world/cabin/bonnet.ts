import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { glsl, pair, swap } from './glsl.ts';
import { SHADOW_ASIDE } from './light.ts';
import { isKind, LOOK_DECLARE } from './trim.ts';

export const BONNET = { coat: 1, coatRough: 0.045, paintRough: 0.3, lid: { ahead: -1.3, facing: 0.6, top: -0.226, tall: 0.062, lean: [0.14, 0.62], shade: [0.62, 0.16] }, sky: { warm: [1, 0.9, 0.74], cool: [0.62, 0.84, 1], from: [0.5, 0.9] }, under: 0.2, land: { level: 0.15, uneven: [0.022, 0.012], turns: [9, 23], left: 0.3, soft: 0.01, broad: 0.13 }, glare: 0.2, spark: 0.3, star: 14 } as const;

export interface BonnetPaint {
  readonly colour: number;
  readonly metalness: number;
  readonly roughness: number;
}

export interface BonnetUniforms {
  readonly uPaint: THREE.IUniform<THREE.Color>;
  readonly uSheen: THREE.IUniform<THREE.Vector2>;
  readonly uMirrored: THREE.IUniform<THREE.Vector3>;
}

const PLACE = `
vTone = _tint.rgb * _tint.rgb;
vFinish = vec4(_look.rg, 0.0, ${isKind('paint')} ? 1.0 : 0.0);
if (vFinish.w > 0.5 && position.z < ${glsl(BONNET.lid.ahead)} && normal.z > ${glsl(BONNET.lid.facing)}) vFinish.z = 1.0 + (${glsl(BONNET.lid.top)} - position.y) / ${glsl(BONNET.lid.tall)};`;

const DECLARE = `
uniform vec3 uPaint;
uniform vec2 uSheen;
uniform vec3 uMirrored;
varying vec3 vTone;
varying vec4 vFinish;`;

const LID = `
if (vFinish.z > 0.5) {
  vec3 lidEye = normalize(vViewPosition), lidUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  normal = normalize(lidUp - lidEye * (dot(lidUp, lidEye) - mix(${pair(BONNET.lid.lean)}, clamp(vFinish.z - 1.0, 0.0, 1.0))));
  nonPerturbedNormal = normal;
}`;

const LAND = `
#if defined( RE_IndirectSpecular )
  vec3 lidSees = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  float lidLine = lidSees.y - ${glsl(BONNET.land.level)} - ${glsl(BONNET.land.uneven[0])} * sin((lidSees.x - lidSees.z) * ${glsl(BONNET.land.turns[0])}) - ${glsl(BONNET.land.uneven[1])} * sin((lidSees.x + lidSees.z) * ${glsl(BONNET.land.turns[1])}), lidSoft = max(fwidth(lidLine), ${glsl(BONNET.land.soft)});
  radiance = min(radiance, radiance.r * uMirrored) * mix(${glsl(BONNET.land.left)}, 1.0, smoothstep(-${glsl(BONNET.land.broad)}, ${glsl(BONNET.land.broad)}, lidLine));
  clearcoatRadiance = min(clearcoatRadiance, clearcoatRadiance.r * uMirrored) * mix(${glsl(BONNET.land.left)}, 1.0, smoothstep(-lidSoft, lidSoft, lidLine));
#endif`;

const CALM = `
float lidShade = vFinish.z > 0.5 ? mix(${pair(BONNET.lid.shade)}, clamp(vFinish.z - 1.0, 0.0, 1.0)) : 1.0;
clearcoatSpecularIndirect *= lidShade / (1.0 + clearcoatSpecularIndirect.r / ${glsl(BONNET.glare)});
reflectedLight.indirectSpecular *= lidShade;
reflectedLight.indirectDiffuse *= lidShade;
reflectedLight.directDiffuse *= lidShade;
if (vFinish.z > 0.5) {
  reflectedLight.directSpecular *= lidShade / (1.0 + reflectedLight.directSpecular.r / ${glsl(BONNET.spark)});
  clearcoatSpecularDirect *= lidShade / (1.0 + clearcoatSpecularDirect.r / ${glsl(BONNET.spark)});
} else {
  clearcoatSpecularDirect /= 1.0 + clearcoatSpecularDirect.r / ${glsl(BONNET.star)};
}`;

export function bonnetVertex(source: string): string {
  return swap(swap(source, '#include <common>', `#include <common>${LOOK_DECLARE}`), '#include <shadowmap_vertex>', `#include <shadowmap_vertex>${SHADOW_ASIDE}${PLACE}`);
}

export function bonnetFragment(source: string): string {
  let next = swap(source, '#include <common>', `#include <common>${DECLARE}`);
  next = swap(next, '#include <color_fragment>', 'diffuseColor.rgb = mix(vTone, uPaint, vFinish.w);');
  next = swap(next, '#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vFinish.x, uSheen.y, vFinish.w);');
  next = swap(next, '#include <metalnessmap_fragment>', 'float metalnessFactor = mix(vFinish.y, uSheen.x, vFinish.w);');
  next = swap(next, '#include <normal_fragment_begin>', `#include <normal_fragment_begin>${LID}`);
  next = swap(next, '#include <lights_fragment_maps>', `#include <lights_fragment_maps>${LAND}`);
  next = swap(next, '#include <lights_fragment_end>', `#include <lights_fragment_end>${CALM}`);
  return swap(next, '#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nmaterial.clearcoat *= vFinish.w;\nmaterial.specularF90 *= mix(1.0, ${glsl(BONNET.under)}, vFinish.w);`);
}

export function mirrored({ r, b }: Pick<THREE.Color, 'r' | 'b'>): [number, number, number] {
  const { warm, cool, from } = BONNET.sky, blue = smoothstep(from[0], from[1], (b - r) / Math.max(b, 0.001));
  return [lerp(warm[0], cool[0], blue), lerp(warm[1], cool[1], blue), lerp(warm[2], cool[2], blue)];
}

export class Bonnet {
  readonly material = new THREE.MeshPhysicalMaterial({ name: 'Bonnet', clearcoat: BONNET.coat, clearcoatRoughness: BONNET.coatRough, side: THREE.DoubleSide, fog: false });
  readonly uniforms: BonnetUniforms = { uPaint: { value: new THREE.Color() }, uSheen: { value: new THREE.Vector2(0, 1) }, uMirrored: { value: new THREE.Vector3(...BONNET.sky.warm) } };

  constructor() {
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = bonnetVertex(shader.vertexShader);
      shader.fragmentShader = bonnetFragment(shader.fragmentShader);
    };
    this.material.customProgramCacheKey = () => 'cabin-bonnet';
  }

  spray({ colour, metalness, roughness }: BonnetPaint): void {
    this.uniforms.uMirrored.value.set(...mirrored(this.uniforms.uPaint.value.setHex(colour)));
    this.uniforms.uSheen.value.set(metalness, Math.max(roughness, BONNET.paintRough));
  }
}
