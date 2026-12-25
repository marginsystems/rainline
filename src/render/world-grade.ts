import type * as THREE from 'three';
import { lerp } from '../../sim/math.ts';

export type GradeTint = readonly [number, number, number];

export interface GradeLook {
  readonly shadows: GradeTint;
  readonly lights: GradeTint;
  readonly contrast: number;
  readonly saturation: number;
  readonly vibrance: number;
  readonly bright: GradeTint;
  readonly pale: number;
  readonly yellow: number;
  readonly leaves: number;
}

export const WORLD_GRADE = {
  hueKept: 0.4,
  pivot: 0.16,
  shadeRange: [0.02, 0.34],
  lightRange: [0.12, 0.62],
  whiteFade: [0.72, 0.98],
  pale: { luma: [0.04, 0.3], colourful: [0.3, 0.6], bright: [0.3, 0.75], calm: 0.6 },
  calm: { perGain: 0.85, colourful: [0.45, 0.9], luma: [0.12, 0.5] },
  yellow: { share: [0.1, 0.45], warm: [0.05, 0.2], bright: [0.4, 0.72], paint: [0.42, 0.66], leaf: [0.02, 0.08], cream: [1.04, 1, 0.93] },
  leaves: { share: [0.42, 0.6], red: [0.28, 0.42], vivid: [0.62, 0.82] },
} as const;

export const PLAIN_LOOK: GradeLook = { shadows: [1, 1, 1], lights: [1, 1, 1], contrast: 1, saturation: 1, vibrance: 0, bright: [1, 0, 1], pale: 0, yellow: 0, leaves: 0 };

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
    bright: mixTint(from.bright, to.bright, share),
    pale: lerp(from.pale, to.pale, share),
    yellow: lerp(from.yellow, to.yellow, share),
    leaves: lerp(from.leaves, to.leaves, share),
  };
}

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const list = (values: readonly number[]): string => values.map(glsl).join(', ');

const UNIFORMS = { shadows: 'uLookShadows', lights: 'uLookLights', shape: 'uLookShape', bright: 'uLookBright', pale: 'uLookPale', yellow: 'uLookYellow', leaves: 'uLookLeaves', graded: 'uLookGraded' } as const;

export const WORLD_GRADE_GLSL = `uniform vec3 ${UNIFORMS.shadows};
uniform vec3 ${UNIFORMS.lights};
uniform vec3 ${UNIFORMS.shape};
uniform vec3 ${UNIFORMS.bright};
uniform float ${UNIFORMS.pale};
uniform float ${UNIFORMS.yellow};
uniform float ${UNIFORMS.leaves};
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
  float peakNow = max(rgb.r, max(rgb.g, rgb.b)), hued = (peakNow - min(rgb.r, min(rgb.g, rgb.b))) / max(peakNow, 0.00001);
  float pale = ${UNIFORMS.pale} * smoothstep(${list(WORLD_GRADE.pale.luma)}, luma) * (1.0 - smoothstep(${list(WORLD_GRADE.pale.colourful)}, hued));
  float warmed = min(smoothstep(${list(WORLD_GRADE.lightRange)}, luma) + pale, 1.0) * (1.0 - max(smoothstep(${list(WORLD_GRADE.whiteFade)}, luma), ${glsl(WORLD_GRADE.pale.calm)} * ${UNIFORMS.pale} * smoothstep(${list(WORLD_GRADE.pale.bright)}, luma)));
  tint *= mix(vec3(1.0), ${UNIFORMS.lights}, warmed);
  vec3 toned = rgb * tint;
  toned *= luma / max(dot(toned, weights), 0.00001);
  float level = ${glsl(WORLD_GRADE.pivot)} * pow(max(luma, 0.0) / ${glsl(WORLD_GRADE.pivot)}, ${UNIFORMS.shape}.x);
  level = mix(level, luma, smoothstep(${list(WORLD_GRADE.lightRange)}, luma));
  toned *= level / max(luma, 0.00001);
  float strongest = max(max(toned.r, max(toned.g, toned.b)), 0.00001), redder = (toned.r - toned.g) / strongest, noBlue = (min(toned.r, toned.g) - toned.b) / strongest;
  float golden = ${UNIFORMS.yellow} * smoothstep(${list(WORLD_GRADE.yellow.share)}, noBlue) * max(smoothstep(${list(WORLD_GRADE.yellow.warm)}, redder), smoothstep(${list(WORLD_GRADE.yellow.bright)}, level)) * (1.0 - smoothstep(${list(WORLD_GRADE.yellow.paint)}, redder)) * (1.0 - smoothstep(${list(WORLD_GRADE.yellow.leaf)}, -redder));
  float sunlitLeaf = smoothstep(${list(WORLD_GRADE.leaves.share)}, noBlue) * (1.0 - smoothstep(${list(WORLD_GRADE.leaves.red)}, redder));
  float vivid = smoothstep(${list(WORLD_GRADE.leaves.vivid)}, 1.0 - min(toned.r, min(toned.g, toned.b)) / strongest);
  golden *= 1.0 - ${UNIFORMS.leaves} * max(sunlitLeaf, vivid);
  const vec3 cream = vec3(${list(WORLD_GRADE.yellow.cream)});
  toned = mix(toned, cream * (level / dot(cream, weights)), golden);
  float most = max(toned.r, max(toned.g, toned.b)), least = min(toned.r, min(toned.g, toned.b));
  float colourful = (most - least) / max(most, 0.00001);
  float amount = ${UNIFORMS.shape}.y + ${UNIFORMS.shape}.z * (1.0 - colourful) * colourful * 4.0;
  float gain = ${UNIFORMS.bright}.x, spare = gain - 1.0;
  amount *= 1.0 - ${glsl(WORLD_GRADE.calm.perGain)} * spare * smoothstep(${list(WORLD_GRADE.calm.colourful)}, colourful) * smoothstep(${list(WORLD_GRADE.calm.luma)}, luma);
  vec3 lit = max(mix(vec3(level), toned, amount), 0.0) * mix(1.0, gain, smoothstep(${UNIFORMS.bright}.y, ${UNIFORMS.bright}.z, luma));
  vec3 over = clamp(lit - 1.0 + spare, 0.0, 2.0 * spare);
  return min(lit, gain) - over * over / max(4.0 * spare, 0.0001);
}`;

const TONE_MAP = 'ACESFilmicToneMapping( gl_FragColor.rgb )';
const GRADED = 'worldGrade( gl_FragColor.rgb )';

export function gradeWorldOutput(material: THREE.RawShaderMaterial | THREE.ShaderMaterial): void {
  if (!material.fragmentShader.includes(TONE_MAP)) throw new Error('world grade: OutputPass shader no longer contains the ACES tone-map anchor');
  material.fragmentShader = material.fragmentShader.replace(TONE_MAP, GRADED).replace('void main()', `${WORLD_GRADE_GLSL}\nvoid main()`);
  material.uniforms[UNIFORMS.shadows] = { value: [...PLAIN_LOOK.shadows] };
  material.uniforms[UNIFORMS.lights] = { value: [...PLAIN_LOOK.lights] };
  material.uniforms[UNIFORMS.shape] = { value: [1, 1, 0] };
  material.uniforms[UNIFORMS.bright] = { value: [...PLAIN_LOOK.bright] };
  material.uniforms[UNIFORMS.pale] = { value: PLAIN_LOOK.pale };
  material.uniforms[UNIFORMS.yellow] = { value: PLAIN_LOOK.yellow };
  material.uniforms[UNIFORMS.leaves] = { value: PLAIN_LOOK.leaves };
  material.uniforms[UNIFORMS.graded] = { value: 0 };
}

export function setWorldLook(material: THREE.RawShaderMaterial | THREE.ShaderMaterial, look: GradeLook | null): void {
  const { [UNIFORMS.shadows]: shadows, [UNIFORMS.lights]: lights, [UNIFORMS.shape]: shape, [UNIFORMS.bright]: bright, [UNIFORMS.pale]: pale, [UNIFORMS.yellow]: yellow, [UNIFORMS.leaves]: leaves, [UNIFORMS.graded]: graded } = material.uniforms;
  if (!shadows || !lights || !shape || !bright || !pale || !yellow || !leaves || !graded) return;
  graded.value = look ? 1 : 0;
  if (!look) return;
  shadows.value = look.shadows;
  lights.value = look.lights;
  shape.value = [look.contrast, look.saturation, look.vibrance];
  bright.value = look.bright;
  pale.value = look.pale;
  yellow.value = look.yellow;
  leaves.value = look.leaves;
}
