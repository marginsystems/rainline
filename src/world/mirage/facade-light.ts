import { glslNumber, glslVector } from './glsl.ts';

export const FACADE_LIGHT = {
  nightfall: [0.32, 0.92],
  lamps: { evening: 0.17, from: 0.2, until: 0.95 },
  side: { warm: [1.12, 1, 0.86], cool: [0.82, 0.94, 1.12] },
  open: { weights: [0.5, 0.9, 0.3], night: 7, least: 0.12 },
  coat: { cool: [0.155, 0.183, 0.202], warm: [0.222, 0.188, 0.15], home: [0.085, 0.09, 0.094], shop: [0.055, 0.056, 0.058], vary: 0.34, spandrel: 0.7 },
  lean: { tilt: 0.042, pillow: 0.016 },
  mirror: {
    horizon: [0.22, 0.165, 0.11], low: [0.058, 0.084, 0.138], high: [0.009, 0.0165, 0.038], block: [0.02, 0.02, 0.022], lamp: [0.85, 0.6, 0.33],
    rise: [0, 0.17], top: [0.06, 0.5], lanes: 6.5, roofs: [0.03, 0.34], roofSoft: 0.012, grain: [52, 70], bright: [0.56, 0.95], glass: 0.2, pane: 0.075, sheen: 0.55,
  },
  street: { colour: [0.33, 0.245, 0.155], level: 4, fade: 20, inGlass: 0.42 },
  blind: [0.075, 0.07, 0.063],
} as const;

export const span = (values: readonly number[]): string => values.map(glslNumber).join(', ');

const { nightfall, lamps, side, open, lean, mirror, street } = FACADE_LIGHT;

export const FACADE_HOURS = `float facadeGlass = 0.0, nightfall = smoothstep(${span(nightfall)}, uTurn), lampsOn = mix(${glslNumber(lamps.evening)}, 1.0, smoothstep(${glslNumber(lamps.from)}, ${glslNumber(lamps.until)}, uTurn));`;

export const MIRROR_GLSL = `float facadeHash(vec2 p){ return fract(sin(dot(p, vec2(41.31, 289.17))) * 15731.743); }
float mirrorNoise(vec2 p){
  vec2 cell = floor(p), inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(facadeHash(cell), facadeHash(cell + vec2(1.0, 0.0)), inside.x), mix(facadeHash(cell + vec2(0.0, 1.0)), facadeHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}
vec3 paneLean(vec2 pane, vec2 inside, vec3 along){
  vec2 tilt = (vec2(facadeHash(pane + 2.7), facadeHash(pane + 8.1)) - 0.5) * ${glslNumber(lean.tilt)} + (inside - 0.5) * ${glslNumber(lean.pillow)};
  return along * tilt.x + vec3(0.0, tilt.y, 0.0);
}
vec3 cityMirror(vec3 ray, vec3 face, vec3 streetLight, float base, float crisp){
  vec3 way = reflect(ray, face);
  float grazing = 1.0 - clamp(dot(-ray, face), 0.0, 1.0), share = base + (1.0 - base) * grazing * grazing * grazing * grazing * grazing * ${glslNumber(mirror.sheen)};
  vec3 seen = mix(${glslVector(mirror.horizon)}, ${glslVector(mirror.low)}, smoothstep(${span(mirror.rise)}, way.y));
  seen = mix(seen, ${glslVector(mirror.high)}, smoothstep(${span(mirror.top)}, way.y));
  float bearing = atan(way.x, way.z), lane = floor(bearing * ${glslNumber(mirror.lanes)}), roof = mix(${span(mirror.roofs)}, facadeHash(vec2(lane, 3.0)) * facadeHash(vec2(lane, 9.0)));
  float block = 1.0 - smoothstep(roof - ${glslNumber(mirror.roofSoft)}, roof + ${glslNumber(mirror.roofSoft)}, way.y);
  float lamps = smoothstep(${span(mirror.bright)}, mirrorNoise(vec2(bearing, way.y) * vec2(${span(mirror.grain)}))) * crisp;
  seen = mix(seen, ${glslVector(mirror.block)} + ${glslVector(mirror.lamp)} * lamps, block);
  return (seen + streetLight * ${glslNumber(street.inGlass)}) * share;
}`;

export const EVENING_WALL = `float eveningShare = bakedShare * (1.0 - uTurn), eveningSun = mix(1.0, mix(vBakeDay.a, vBakeNight.a, uDusk), eveningShare);
vec3 eveningWay = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
vec3 eveningLight = bakedDay * mix(${glslVector(side.cool)}, ${glslVector(side.warm)}, 0.5 + 0.5 * dot(eveningWay.xz, normalize(uDayWay.xz + vec2(0.0001))));
float openNight = clamp(dot(bakedNight, ${glslVector(open.weights)}) * ${glslNumber(open.night)}, ${glslNumber(open.least)}, 1.0), openDay = clamp(dot(bakedDay, ${glslVector(open.weights)}), ${glslNumber(open.least)}, 1.0);
reflectedLight.directDiffuse *= eveningSun;
reflectedLight.directSpecular *= eveningSun;
#if defined( RE_IndirectDiffuse )
  irradiance = mix(irradiance, eveningLight * PI * bakedLean, eveningShare);
#endif
#if defined( RE_IndirectSpecular )
  radiance *= mix(1.0, mix(openDay, openNight, smoothstep(${span(nightfall)}, uTurn)) / openNight, bakedShare);
#endif`;

export const FACADE_LIT = `${EVENING_WALL}
#if defined( RE_IndirectSpecular )
  radiance *= mix(1.0, 1.0 - nightfall, facadeGlass);
#endif`;
