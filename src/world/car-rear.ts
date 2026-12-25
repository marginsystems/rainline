import { bounced, type Dressing } from './car-coat.ts';

export const WEAVE = {
  tow: 0.0085,
  dark: 0.011,
  light: 0.05,
  tilt: 0.16,
  tiltFrom: 0.1,
  tiltTo: 0.28,
  fadeFrom: 0.28,
  fadeTo: 0.62,
  day: 0.35,
} as const;

export const TAIL_LAMP = {
  core: 2.1,
  coreBrake: 2.2,
  lens: 0.2,
  lensBrake: 1.1,
  day: 1.35,
  night: 1.6,
  rib: 0.0125,
  ribFloor: 0.42,
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export const CARBON: Dressing = {
  key: 'carbon',
  parts: ['carbon'],
  declare: 'uniform mat3 normalMatrix;',
  uniforms: {},
  spill: true,
  surface: `
vec3 weaveWay = abs(normalize(vRestNormal));
vec2 weavePlace = (weaveWay.y > max(weaveWay.x, weaveWay.z) ? vRest.xz : weaveWay.x > weaveWay.z ? vRest.zy : vRest.xy) / ${glsl(WEAVE.tow)};
vec2 weaveStep = fwidth(weavePlace);
float weaveFar = max(weaveStep.x, weaveStep.y), weaveShow = (1.0 - smoothstep(${glsl(WEAVE.fadeFrom)}, ${glsl(WEAVE.fadeTo)}, weaveFar)) * mix(${glsl(WEAVE.day)}, 1.0, uCarNight);
vec2 weaveCell = floor(weavePlace), weaveIn = fract(weavePlace) - 0.5;
float weaveOver = step(mod(weaveCell.x - weaveCell.y, 4.0), 1.5);
float weaveRound = 1.0 - 1.6 * (weaveOver > 0.5 ? weaveIn.x * weaveIn.x : weaveIn.y * weaveIn.y);
diffuseColor.rgb = vec3(mix(${glsl((WEAVE.dark + WEAVE.light) / 2)}, mix(${glsl(WEAVE.dark)}, ${glsl(WEAVE.light)}, weaveOver) * weaveRound, weaveShow));
normal = normalize(normal + normalMatrix * (weaveOver > 0.5 ? vec3(weaveIn.x, 0.0, 0.0) : vec3(0.0, weaveIn.y, 0.0)) * ${glsl(WEAVE.tilt)} * (1.0 - smoothstep(${glsl(WEAVE.tiltFrom)}, ${glsl(WEAVE.tiltTo)}, weaveFar)));`,
};

export const UNDERTRAY: Dressing = { ...CARBON, key: 'undertray', spill: false, tucked: 'under' };

export const LENS: Dressing = {
  key: 'lens',
  parts: ['lens'],
  declare: '',
  uniforms: {},
  spill: false,
  surface: `
float ribPlace = (abs(vRest.x) + vRest.y * 0.6) / ${glsl(TAIL_LAMP.rib)};
float ribShow = 1.0 - smoothstep(0.3, 0.7, fwidth(ribPlace));
float rib = abs(fract(ribPlace) - 0.5) * 2.0;
totalEmissiveRadiance *= mix(${glsl((1 + TAIL_LAMP.ribFloor) / 2)}, mix(${glsl(TAIL_LAMP.ribFloor)}, 1.0, smoothstep(0.15, 0.5, rib)), ribShow);`,
};

export const CLEAR: Dressing = { key: 'clear', declare: '', surface: '', uniforms: {}, spill: false, parts: [] };

export const PLASTIC_BY_DAY = 0.58;

export const ROAD_LIGHT: Readonly<Record<string, number>> = { Bumper: 8, Undertray: 8, Trim: 5, Graphite: 4, Slat: 3, Accent: 2, TipHousing: 1, Tyre: 0.5 };

export function roadLit(material: string, base: Dressing, part = 1): Dressing {
  const share = ROAD_LIGHT[material];
  return share === undefined ? base : bounced(base, Number((share * part).toFixed(3)), material === 'Tyre');
}

export const PLASTIC: Dressing = { ...CLEAR, key: 'plastic', parts: ['plastic'], surface: `diffuseColor.rgb *= mix(${glsl(PLASTIC_BY_DAY)}, 1.0, uCarNight);` };

export const HOUSING: Dressing = { ...CLEAR, key: 'housing', tucked: 'under' };

export const SLAT: Dressing = { ...CLEAR, key: 'slat', tucked: 'behind' };
