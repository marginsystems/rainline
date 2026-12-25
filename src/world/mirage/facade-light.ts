import { BAKE } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import { streetLight } from './street-light.ts';

export const FACADE_LIGHT = {
  nightfall: [0.32, 0.92],
  lamps: { evening: 0.05, from: 0.14, until: 0.94, takes: 0.16, climb: 0.55, tall: 96 },
  side: { warm: [1.46, 1.1, 0.74], cool: [0.6, 0.72, 0.92] },
  open: { weights: [0.5, 0.9, 0.3], night: 7, least: 0.12 },
  coat: { cool: [0.155, 0.183, 0.202], warm: [0.222, 0.188, 0.15], home: [0.085, 0.09, 0.094], shop: [0.055, 0.056, 0.058], vary: 0.12, spandrel: 0.7 },
  lean: { tilt: 0.014, pillow: 0.007 },
  mirror: {
    horizon: [0.22, 0.165, 0.11], low: [0.058, 0.084, 0.138], high: [0.009, 0.0165, 0.038], block: [0.02, 0.02, 0.022], lamp: [0.85, 0.6, 0.33],
    rise: [0, 0.17], top: [0.06, 0.5], lanes: 6.5, roofs: [0.03, 0.34], roofSoft: 0.012, grain: [52, 70], bright: [0.56, 0.95], glass: 0.25, pane: 0.075, sheen: 0.55,
  },
  street: { colour: [0.33, 0.26, 0.185], level: 4, fade: 20, inGlass: 0.42 },
  run: {
    low: [1.5, 1.14, 0.8], middle: [1.02, 0.98, 1], high: [0.58, 0.8, 1.16], rise: [0.03, 0.27], top: [0.2, 0.68], away: 0.36, toward: 1.4,
    cloud: { grain: [1.7, 4.6], share: [0.28, 0.78], lit: [1.24, 1.08, 0.96], clear: [0.8, 0.88, 1] }, roofs: { lanes: 5.5, high: [0.015, 0.2], soft: 0.008, tone: [0.34, 0.33, 0.35] },
  },
  split: { plain: 0.66, lamp: [0.07, 0.36], glow: [1.1, 1.02, 0.94], low: [0.76, 0.88, 1.02], high: [0.46, 0.64, 0.9], climb: [5, 36] },
  blind: [0.034, 0.032, 0.029],
  climb: { level: 6, fall: 8, left: 0.2 },
  tower: { rise: [14, 118], left: [0.4, 0.47, 0.62] },
  city: { sky: [0.026, 0.033, 0.049], lift: 0.3, up: [0.036, 0.028, 0.019], upFall: 42, street: [0.128, 0.092, 0.055], level: 3, fall: 8, shut: 0.6 },
} as const;

export const span = (values: readonly number[]): string => values.map(glslNumber).join(', ');

const { nightfall, lamps, side, open, lean, mirror, street, run, split, climb, tower, city } = FACADE_LIGHT;

export const FACADE_HOURS = `vec3 facadeSky = vec3(1.0);
float facadeGlass = 0.0, nightfall = smoothstep(${span(nightfall)}, uTurn), lampsOn = mix(${glslNumber(lamps.evening)}, 1.0, smoothstep(${glslNumber(lamps.from)}, ${glslNumber(lamps.until)}, uTurn));`;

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
vec3 eveningRun(vec3 way){
  float up = max(way.y, 0.0), bearing = atan(way.x, way.z), toward = 0.5 + 0.5 * dot(normalize(way.xz + vec2(0.0001)), normalize(uDayWay.xz + vec2(0.0001)));
  float cloud = smoothstep(${span(run.cloud.share)}, mirrorNoise(vec2(bearing, up) * vec2(${span(run.cloud.grain)}))), lane = floor(bearing * ${glslNumber(run.roofs.lanes)});
  vec3 seen = mix(mix(${glslVector(run.low)}, ${glslVector(run.middle)}, smoothstep(${span(run.rise)}, up)), ${glslVector(run.high)}, smoothstep(${span(run.top)}, up));
  seen *= mix(${glslVector(run.cloud.clear)}, ${glslVector(run.cloud.lit)}, cloud) * mix(${glslNumber(run.away)}, ${glslNumber(run.toward)}, toward * toward);
  float roof = mix(${span(run.roofs.high)}, facadeHash(vec2(lane, 5.0)) * facadeHash(vec2(lane, 11.0)));
  return seen * mix(vec3(1.0), ${glslVector(run.roofs.tone)}, 1.0 - smoothstep(roof - ${glslNumber(run.roofs.soft)}, roof + ${glslNumber(run.roofs.soft)}, way.y));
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

export interface LampSplit {
  readonly plain: number;
  readonly lamp: readonly [number, number];
  readonly glow: readonly [number, number, number];
  readonly low: readonly [number, number, number];
  readonly high: readonly [number, number, number];
  readonly climb: readonly [number, number];
}

export const lampSplit = ({ plain, lamp, glow, low, high, climb }: LampSplit): string => `float lampShare = smoothstep(${span(lamp)}, max(bakedNight.r, bakedNight.g));
vec3 lampTone = mix(mix(${glslVector(low)}, ${glslVector(high)}, smoothstep(${span(climb)}, vMirage.y)), ${glslVector(glow)}, lampShare);
#if defined( RE_IndirectDiffuse )
  irradiance = mix(irradiance, mix(irradiance, vec3(dot(irradiance, vec3(0.2126, 0.7152, 0.0722))), ${glslNumber(plain)}) * lampTone, bakedShare * smoothstep(${span(nightfall)}, uTurn));
#endif`;

export const eveningWall = (near: string, seat: string): string => `float eveningShare = bakedShare * (1.0 - uTurn) * (1.0 - uTurn), eveningSun = mix(1.0, mix(vBakeDay.a, vBakeNight.a, uDusk), bakedShare * (1.0 - smoothstep(${span(BAKE.sunGone)}, uTurn)));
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
#endif
${lampSplit(split)}
#if defined( RE_IndirectDiffuse )
  float darkShare = bakedShare * smoothstep(${span(nightfall)}, uTurn);
  irradiance *= mix(1.0, mix(${glslNumber(climb.left)}, 1.0, exp(-max(vMirage.y - ${glslNumber(climb.level)}, 0.0) / ${glslNumber(climb.fall)})), darkShare * ${near});
  irradiance += PI * darkShare * mix(${glslNumber(city.shut)}, 1.0, openNight) * (${glslVector(city.sky)} * (${glslNumber(1 - city.lift)} + ${glslNumber(city.lift)} * eveningWay.y) + ${glslVector(city.up)} * exp(-max(vMirage.y, 0.0) / ${glslNumber(city.upFall)}) + ${glslVector(city.street)} * exp(-max(vMirage.y - ${glslNumber(city.level)}, 0.0) / ${glslNumber(city.fall)}));
  irradiance *= mix(vec3(1.0), mix(vec3(1.0), ${glslVector(tower.left)}, smoothstep(${span(tower.rise)}, vMirage.y)), darkShare * (1.0 - ${near}));
  ${streetLight(near, seat)}
#endif`;

export const facadeLit = (near: string, seat: string): string => `${eveningWall(near, seat)}
#if defined( RE_IndirectSpecular )
  radiance *= mix(vec3(1.0), facadeSky * (1.0 - nightfall), facadeGlass);
#endif`;
