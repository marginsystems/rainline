import { WIDE_SHARE } from '../render/close-shadow.ts';
import { SHADOW_COVER } from '../render/stable-shadows.ts';

export const CAR_SHADE = {
  taps: [[-0.92, 0.3], [-0.66, -0.55], [-0.4, 0.62], [-0.13, -0.2], [0.13, 0.36], [0.4, -0.62], [0.66, 0.55], [0.92, -0.3]],
  smear: { along: 1.3, across: 0.35 },
  above: { car: 5, rig: 9 },
  edge: [0.03, 0.97],
  left: { sky: [0.58, 0.65, 0.73], mirror: 0.86, bounce: 0.45 },
} as const;

const { taps, smear, above, edge, left } = CAR_SHADE;
const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const list = (values: readonly number[]): string => values.map(glsl).join(', ');

const SHADOWED = '#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0 && NUM_DIR_LIGHTS > 0';

export const smearedSun = (sunAt: (along: number, across: number) => number): number => {
  const seen = taps.reduce((sum, [along, across]) => sum + sunAt(along * smear.along, across * smear.across), 0) / taps.length;
  return Math.min(Math.max((seen - edge[0]) / (edge[1] - edge[0]), 0), 1);
};

export const CAR_SHADE_DECLARE = `
${SHADOWED}
  uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
  const vec2 SHADE_TAPS[${taps.length}] = vec2[${taps.length}](${taps.map((tap) => `vec2(${list(tap)})`).join(', ')});
#endif`;

export const carShade = (ahead: string, night: string, clear: number = above.car): string => `float carSun = 1.0;
${SHADOWED}
  if (${night} < 1.0) {
    mat3 shadeTurn = mat3(directionalShadowMatrix[0]);
    vec3 shadeAhead = ${ahead}, shadeAlong = shadeTurn * shadeAhead * ${glsl(smear.along)}, shadeAcross = shadeTurn * vec3(shadeAhead.z, 0.0, -shadeAhead.x) * ${glsl(smear.across)};
    vec3 shadeAt = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w + shadeTurn * (vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz * ${glsl(clear)};
    float shadeSeen = 0.0;
    for (int tap = 0; tap < ${taps.length}; tap++) {
      vec3 shadeTap = shadeAt + shadeAlong * SHADE_TAPS[tap].x + shadeAcross * SHADE_TAPS[tap].y;
      shadeSeen += texture(directionalShadowMap[0], vec3(shadeTap.x, shadeTap.y * ${glsl(WIDE_SHARE)}, shadeTap.z));
    }
    carSun = mix(1.0, clamp((shadeSeen * ${glsl(1 / taps.length)} - ${glsl(edge[0])}) / ${glsl(Number((edge[1] - edge[0]).toFixed(3)))}, 0.0, 1.0), ${SHADOW_COVER}(vec4(shadeAt, 1.0)) * (1.0 - ${night}));
  }
#endif
vec3 carSky = mix(vec3(${list(left.sky)}), vec3(1.0), carSun);
float carMirror = mix(${glsl(left.mirror)}, 1.0, carSun), carBounce = mix(${glsl(left.bounce)}, 1.0, carSun);
if (!receiveShadow) {
  reflectedLight.directDiffuse *= carSun;
  reflectedLight.directSpecular *= carSun;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect *= carSun;
  #endif
}
#if defined( RE_IndirectDiffuse )
  irradiance *= carSky;
  iblIrradiance *= carSky;
#endif`;

export const COAT_SHADE = `${carShade('vAhead', 'uCarNight')}
bodyDeep *= carMirror;
bodyRoad *= carBounce;
bodyLeast *= carBounce;`;

export const TRAFFIC_MIRROR = `#if defined( RE_IndirectSpecular )
  radiance *= carMirror;
  #ifdef USE_CLEARCOAT
    clearcoatRadiance *= carMirror;
  #endif
#endif`;
