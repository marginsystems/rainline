import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const COAST_GRADE = {
  slate: [0.91, 1.0, 1.09],
  amber: [1.055, 1.01, 0.92],
  dayAmber: [1.13, 1.02, 0.82],
  shadowFade: [0.035, 0.30],
  warmRange: [0.04, 0.24],
  whiteFade: [0.50, 0.92],
  contrastRange: [0.04, 0.29],
  contrastGain: [-0.22, 0.16],
  dayContrastGain: [-0.9, 0.55],
  saturation: 0.98,
  daySaturation: 0.86,
  dayGamma: 1.25,
} as const;

export const GRADE_DAY_UNIFORM = 'uGradeDay';

const glslFloat = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const glslList = (values: readonly number[]): string => values.map(glslFloat).join(', ');

const grade = `uniform float ${GRADE_DAY_UNIFORM};
vec3 coastGrade(vec3 rgb) {
  const vec3 weights = vec3(0.2126, 0.7152, 0.0722);
  float luma = dot(rgb, weights);
  float shade = 1.0 - smoothstep(${glslList(COAST_GRADE.shadowFade)}, luma);
  float warm = smoothstep(${glslList(COAST_GRADE.warmRange)}, rgb.r - rgb.b);
  vec3 tint = mix(vec3(1.0), vec3(${glslList(COAST_GRADE.slate)}), shade * (1.0 - warm));
  vec3 amber = mix(vec3(${glslList(COAST_GRADE.amber)}), vec3(${glslList(COAST_GRADE.dayAmber)}), ${GRADE_DAY_UNIFORM});
  tint *= mix(vec3(1.0), amber, warm * (1.0 - smoothstep(${glslList(COAST_GRADE.whiteFade)}, luma)));
  vec3 tinted = rgb * tint;
  vec2 gainEnds = mix(vec2(${glslList(COAST_GRADE.contrastGain)}), vec2(${glslList(COAST_GRADE.dayContrastGain)}), ${GRADE_DAY_UNIFORM});
  float gain = mix(gainEnds.x, gainEnds.y, smoothstep(${glslList(COAST_GRADE.contrastRange)}, luma));
  float level = luma + gain * luma * (1.0 - luma) * (1.0 - smoothstep(${glslList(COAST_GRADE.whiteFade)}, luma));
  float saturation = mix(${glslFloat(COAST_GRADE.saturation)}, ${glslFloat(COAST_GRADE.daySaturation)}, ${GRADE_DAY_UNIFORM});
  vec3 graded = clamp(mix(vec3(level), tinted * (level / max(dot(tinted, weights), 0.00001)), saturation), 0.0, 1.0);
  return pow(max(graded, 0.0), vec3(mix(1.0, ${glslFloat(COAST_GRADE.dayGamma)}, ${GRADE_DAY_UNIFORM})));
}`;

const TONE_MAP_ANCHOR = 'AgXToneMapping( gl_FragColor.rgb )';
const GRADED_TONE_MAP = 'coastGrade(AgXToneMapping(gl_FragColor.rgb))';

export function coastGradedOutput(): OutputPass {
  const output = new OutputPass();
  const shader = output.material.fragmentShader
    .replace('void main()', `${grade}\nvoid main()`)
    .replace(TONE_MAP_ANCHOR, GRADED_TONE_MAP);
  if (!shader.includes(GRADED_TONE_MAP)) {
    throw new Error('coast grade: OutputPass shader no longer contains the AgX tone-map anchor');
  }
  output.material.fragmentShader = shader;
  output.material.uniforms[GRADE_DAY_UNIFORM] = { value: 0 };
  return output;
}

export function setGradeDaylight(output: OutputPass, day: number): void {
  const uniform = output.material.uniforms[GRADE_DAY_UNIFORM];
  if (uniform) uniform.value = THREE.MathUtils.clamp(day, 0, 1);
}
