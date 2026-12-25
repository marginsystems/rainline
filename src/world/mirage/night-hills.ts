import { glslNumber as number, glslVector as vector } from './glsl.ts';

export const NIGHT_HILLS = {
  town: { at: [420, 160], reach: [135, 215], sunk: 0.3 },
  sky: { high: [0.0068, 0.0165, 0.0385], low: [0.0185, 0.041, 0.076], glow: [0.104, 0.0775, 0.029], fall: 11, cloud: [0.027, 0.0295, 0.035] },
  far: { top: 0.165, swells: [[8, 0.09], [31, 0.034], [97, 0.011], [311, 0.0036]], shift: 5.3, dark: [0.0125, 0.0185, 0.03] },
  near: { top: 0.085, swells: [[12, 0.066], [41, 0.026], [133, 0.009], [421, 0.0032]], shift: 1.7, dark: [0.0075, 0.0105, 0.0165] },
  haze: { colour: [0.036, 0.0345, 0.036], fall: 9 },
  edge: 0.0011,
  windows: {
    far: { cell: 0.0061, share: [1, 0.1], fine: 0.0033, tilt: [0.891, 0.454], seed: 3.7, gain: 0.78 },
    near: { cell: 0.0077, share: [1, 0.2], fine: 0.0043, tilt: [0.921, -0.391], seed: 41.3, gain: 1 },
    fine: { share: 0.8, high: 0.45, from: -4.6, span: 3.4 },
    quarter: { around: 82, grain: 13, lean: 26, least: 0.045, over: [0.32, 0.76], crest: [0.8, 1] },
    level: { from: -3.7, span: 5.8, curve: 3 },
    size: 0.00072,
    least: 0.95,
    dot: { core: 0.4, rim: 1.25, spread: 1.6 },
    jitter: 0.62,
  },
  roads: { every: 0.047, lamps: 0.0066, waves: [[2, 0.026], [7, 0.011], [19, 0.0042]], lit: 0.62, block: 5.2, colour: [1, 0.48, 0.15], gain: 0.95, crest: [0.7, 0.94] },
  masts: { every: 0.23, share: 0.55, stands: [0.2, 0.6], above: 0.012, colour: [1.5, 0.1, 0.05] },
  tones: { sodium: [1, 0.46, 0.14], warm: [1, 0.6, 0.27], pale: [1, 0.8, 0.56], mix: [0.42, 0.86] },
  shine: [0.024, 0.0165, 0.008],
} as const;

const { town, sky, far, near, haze, edge, windows, roads, masts, tones, shine } = NIGHT_HILLS, span = (values: readonly number[]): string => values.map(number).join(', ');

type Ridge = { readonly top: number; readonly swells: readonly (readonly [count: number, high: number])[]; readonly shift: number; readonly dark: readonly number[] };
type Lit = typeof windows.far | typeof windows.near;

export const hillTop = ({ top, swells }: Ridge): number => swells.reduce((sum, [, high]) => sum + high, top);
const highest = Math.max(hillTop(far), hillTop(near)) + masts.above + edge * 4;

const ridge = ({ top, swells, shift }: Ridge): string => `${number(top)} + ${swells.map(([count, high], i) => `${number(high)} * hillSwell(hillTurn, ${number(count)}, ${number(shift + i * 11.5)})`).join(' + ')}`;

const layer = (name: string, { dark }: Ridge, { cell, share, fine, tilt, seed, gain }: Lit): string => `  if (hillHigh < ${name}Top + ${number(edge * 2)}) {
    float climbed = clamp(hillHigh / ${name}Top, 0.0, 1.0), solid = 1.0 - smoothstep(-hillPixel, hillPixel + ${number(edge)}, hillHigh - ${name}Top), quarter = mix(${number(windows.quarter.least)}, 1.0, smoothstep(${span(windows.quarter.over)}, hillNoise(vec2(hillTurn * ${number(windows.quarter.around)} + hillAt.y * ${number(Number((windows.quarter.lean * tilt[1]).toFixed(3)))}, hillAt.y * ${number(windows.quarter.grain)}) + ${number(seed)}, ${number(windows.quarter.around)}))) * (1.0 - smoothstep(${span(windows.quarter.crest)}, climbed));
    vec3 slope = mix(${vector(dark)}, ${vector(haze.colour)}, exp(-hillHigh * ${number(haze.fall)})) + ${vector(shine)} * quarter * (1.0 - climbed) * ${number(gain)};
    vec2 leant = vec2(dot(hillAt, ${vector(tilt)}), dot(hillAt, vec2(${number(-tilt[1])}, ${number(tilt[0])})));
    slope += (hillLamps(leant, ${number(cell)}, mix(${span(share)}, climbed) * quarter, hillLeast, ${number(seed)}, ${span([windows.level.from, windows.level.span])}) + hillLamps(leant, ${number(fine)}, mix(1.0, ${number(windows.fine.high)}, climbed) * quarter * ${number(windows.fine.share)}, hillLeast, ${number(seed + 7)}, ${span([windows.fine.from, windows.fine.span])})) * ${number(gain)};
    slope += hillRoad(hillAt + vec2(0.0, ${number(seed)}), hillLeast) * ${number(gain)} * (1.0 - smoothstep(${span(roads.crest)}, climbed));
    behind = mix(behind, slope, solid * share);
  }`;

export const NIGHT_HILLS_GLSL = `float hillHash(vec2 p){ return fract(sin(dot(p, vec2(41.31, 289.17))) * 15731.743); }
float hillSwell(float turn, float count, float seed){
  float cell = floor(turn * count), inside = fract(turn * count);
  return mix(hillHash(vec2(mod(cell, count), seed)), hillHash(vec2(mod(cell + 1.0, count), seed)), inside * inside * (3.0 - 2.0 * inside));
}
float hillNoise(vec2 p, float whole){
  vec2 cell = floor(p), inside = fract(p), sides = mod(vec2(cell.x, cell.x + 1.0), whole);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(hillHash(vec2(sides.x, cell.y)), hillHash(vec2(sides.y, cell.y)), inside.x), mix(hillHash(vec2(sides.x, cell.y + 1.0)), hillHash(vec2(sides.y, cell.y + 1.0)), inside.x), inside.y);
}
float hillDot(vec2 off, float pixel){
  float radius = max(${number(windows.size)}, pixel * ${number(windows.least)});
  return (1.0 - smoothstep(radius * ${number(windows.dot.core)}, radius * ${number(windows.dot.rim)}, length(off))) * min(${number(windows.size)} * ${number(windows.size)} / (radius * radius) * ${number(windows.dot.spread)}, 1.0);
}
vec3 hillLamps(vec2 at, float cell, float share, float pixel, float seed, float from, float wide){
  vec2 grid = at / cell, id = floor(grid) + seed, off = (fract(grid) - 0.5 - (vec2(hillHash(id + 3.1), hillHash(id + 9.7)) - 0.5) * ${number(windows.jitter)}) * cell;
  float lit = step(hillHash(id), share), strong = hillHash(id * 1.3 + 17.0), hue = hillHash(id * 1.7 + 5.0);
  vec3 tone = hue < ${number(tones.mix[0])} ? ${vector(tones.sodium)} : hue < ${number(tones.mix[1])} ? ${vector(tones.warm)} : ${vector(tones.pale)};
  return tone * lit * exp2(from + wide * pow(max(strong, 0.0001), ${number(windows.level.curve)})) * hillDot(off, pixel);
}
vec3 hillRoad(vec2 at, float pixel){
  float winding = at.y + ${roads.waves.map(([often, high]) => `${number(high)} * sin(at.x * ${number(often)})`).join(' + ')}, row = floor(winding / ${number(roads.every)}), along = at.x / ${number(roads.lamps)};
  vec2 off = vec2((fract(along) - 0.5) * ${number(roads.lamps)}, (fract(winding / ${number(roads.every)}) - 0.5) * ${number(roads.every)});
  return ${vector(roads.colour)} * ${number(roads.gain)} * step(hillHash(vec2(floor(at.x * ${number(roads.block)}), row)), ${number(roads.lit)}) * hillDot(off, pixel);
}
float townShare(vec3 eye){ return 1.0 - smoothstep(${span(town.reach)}, distance(eye.xz, ${vector(town.at)})); }
vec3 hillCity(vec3 dir, vec3 behind, float share, float pixel){
  float flatWay = max(length(dir.xz), 0.05), hillHigh = dir.y / flatWay, hillPixel = max(pixel / flatWay, 0.00001), stands = mix(${number(town.sunk)}, 1.0, share);
  if (hillHigh < 0.0 || hillHigh > ${number(Number(highest.toFixed(4)))}) return behind;
  float hillAround = atan(dir.x, dir.z), hillTurn = hillAround * 0.15915494 + 0.5, farTop = (${ridge(far)}) * stands, nearTop = (${ridge(near)}) * stands;
  vec2 hillAt = vec2(hillAround, hillHigh / stands);
  float hillLeast = hillPixel / stands;
  float mastAt = floor(hillAround / ${number(masts.every)}), mastAcross = (mastAt + ${number(masts.stands[0])} + ${number(masts.stands[1])} * hillHash(vec2(mastAt, 71.0))) * ${number(masts.every)};
  behind += ${vector(masts.colour)} * step(hillHash(vec2(mastAt, 83.0)), ${number(masts.share)}) * hillDot(vec2(hillAround - mastAcross, hillHigh - farTop - ${number(masts.above)}), hillPixel) * share;
${layer('far', far, windows.far)}
${layer('near', near, windows.near)}
  return behind;
}`;

export const townSky = (colour: string, low: string, up: string): string => `mix(${colour}, mix(${vector(sky.high)}, ${vector(sky.low)}, ${low}) + ${vector(sky.glow)} * exp(-max(${up}, 0.0) * ${number(sky.fall)}), inTown)`;
export const townCloud = `${vector(sky.cloud)} * inTown`;
