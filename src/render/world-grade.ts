import type * as THREE from 'three';
import { lerp } from '../../sim/math.ts';

export type GradeTint = readonly [number, number, number];

export interface GradeLook {
  readonly shadows: GradeTint;
  readonly lights: GradeTint;
  readonly contrast: number;
  readonly saturation: number;
  readonly vibrance: number;
}

export const WORLD_GRADE = {
  hueKept: 0.4,
  pivot: 0.16,
  shadeRange: [0.02, 0.34],
  lightRange: [0.12, 0.62],
  whiteFade: [0.72, 0.98],
} as const;

export const PLAIN_LOOK: GradeLook = { shadows: [1, 1, 1], lights: [1, 1, 1], contrast: 1, saturation: 1, vibrance: 0 };

const mixTint = (from: GradeTint, to: GradeTint, share: number): GradeTint => [lerp(from[0], to[0], share), lerp(from[1], to[1], share), lerp(from[2], to[2], share)];

export function blendLooks(from: GradeLook, to: GradeLook, share: number): GradeLook {
  if (share <= 0) return from;
  if (share >= 1) return to;
  return {
    shadows: mixTint(from.shadows, to.shadows, share),
    lights: mixTint(from.lights, to.lights, share),
    contrast: lerp(from.contrast, to.contrast, share),
    saturation: lerp(from.saturation, to.saturation, share),
    vibrance: lerp(from.vibrance, to.vibrance, share),
  };
}

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const list = (values: readonly number[]): string => values.map(glsl).join(', ');

const UNIFORMS = { shadows: 'uLookShadows', lights: 'uLookLights', shape: 'uLookShape', graded: 'uLookGraded' } as const;

export const WORLD_GRADE_GLSL = `uniform vec3 ${UNIFORMS.shadows};
uniform vec3 ${UNIFORMS.lights};
uniform vec3 ${UNIFORMS.shape};
uniform float ${UNIFORMS.graded};
vec3 lookCurve(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 worldGrade(vec3 scene){
  if (${UNIFORMS.graded} < 0.5) return ACESFilmicToneMapping(scene);
  const vec3 weights = vec3(0.2126, 0.7152, 0.0722);
  vec3 light = max(scene * toneMappingExposure, 0.0);
  float peak = max(light.r, max(light.g, light.b));
  vec3 kept = light / max(peak, 0.00001) * lookCurve(vec3(peak)).r;
  vec3 rgb = mix(lookCurve(light), kept, ${glsl(WORLD_GRADE.hueKept)});
  float luma = dot(rgb, weights);
  vec3 tint = mix(${UNIFORMS.shadows}, vec3(1.0), smoothstep(${list(WORLD_GRADE.shadeRange)}, luma));
  tint *= mix(vec3(1.0), ${UNIFORMS.lights}, smoothstep(${list(WORLD_GRADE.lightRange)}, luma) * (1.0 - smoothstep(${list(WORLD_GRADE.whiteFade)}, luma)));
  vec3 toned = rgb * tint;
  toned *= luma / max(dot(toned, weights), 0.00001);
  float level = ${glsl(WORLD_GRADE.pivot)} * pow(max(luma, 0.0) / ${glsl(WORLD_GRADE.pivot)}, ${UNIFORMS.shape}.x);
  level = mix(level, luma, smoothstep(${list(WORLD_GRADE.lightRange)}, luma));
  toned *= level / max(luma, 0.00001);
  float most = max(toned.r, max(toned.g, toned.b)), least = min(toned.r, min(toned.g, toned.b));
  float colourful = (most - least) / max(most, 0.00001);
  float amount = ${UNIFORMS.shape}.y + ${UNIFORMS.shape}.z * (1.0 - colourful) * colourful * 4.0;
  return clamp(mix(vec3(level), toned, amount), 0.0, 1.0);
}`;

const TONE_MAP = 'ACESFilmicToneMapping( gl_FragColor.rgb )';
const GRADED = 'worldGrade( gl_FragColor.rgb )';

export function gradeWorldOutput(material: THREE.RawShaderMaterial | THREE.ShaderMaterial): void {
  if (!material.fragmentShader.includes(TONE_MAP)) throw new Error('world grade: OutputPass shader no longer contains the ACES tone-map anchor');
  material.fragmentShader = material.fragmentShader.replace(TONE_MAP, GRADED).replace('void main()', `${WORLD_GRADE_GLSL}\nvoid main()`);
  material.uniforms[UNIFORMS.shadows] = { value: [...PLAIN_LOOK.shadows] };
  material.uniforms[UNIFORMS.lights] = { value: [...PLAIN_LOOK.lights] };
  material.uniforms[UNIFORMS.shape] = { value: [1, 1, 0] };
  material.uniforms[UNIFORMS.graded] = { value: 0 };
}

export function setWorldLook(material: THREE.RawShaderMaterial | THREE.ShaderMaterial, look: GradeLook | null): void {
  const { [UNIFORMS.shadows]: shadows, [UNIFORMS.lights]: lights, [UNIFORMS.shape]: shape, [UNIFORMS.graded]: graded } = material.uniforms;
  if (!shadows || !lights || !shape || !graded) return;
  graded.value = look ? 1 : 0;
  if (!look) return;
  shadows.value = look.shadows;
  lights.value = look.lights;
  shape.value = [look.contrast, look.saturation, look.vibrance];
}
