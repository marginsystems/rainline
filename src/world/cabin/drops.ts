import { damp, smoothstep } from '../../../sim/math.ts';
import { glsl, pair, vector } from './glsl.ts';

export interface Beads {
  readonly cell: readonly [number, number];
  readonly seed: number;
  readonly share: number;
  readonly size: readonly [number, number];
  readonly longer: number;
  readonly pace: number;
}

export const DROPS = {
  speck: { cell: [0.0095, 0.011], seed: 0, share: 0.58, size: [0.0008, 0.0021], longer: 0.5, pace: 0 },
  drop: { cell: [0.019, 0.041], seed: 31, share: 0.9, size: [0.0021, 0.006], longer: 1.1, pace: 3 },
  run: {
    cell: 0.03, length: 0.52, seed: 3, share: 0.8, size: [0.0034, 0.0064], longer: 0.6, head: 0.93, sheer: 2.4,
    tail: { calm: 0.03, windy: 0.22, slim: [0.42, 0.4], beads: 118, alone: [0.06, 0.3], gap: 1.2, whole: -0.3, gone: 0.9, swell: 1.6, solid: [0.55, 0.95] },
    sway: { wave: 34, wide: 0.003, steady: 0.35 },
  },
  pace: { up: 0.0034, down: -0.07, least: 0.05, step: 0.05, steps: 29, wrap: 1000, turns: 50 },
  wind: { calm: 25, full: 150, glide: 0.35, spread: 1, level: 0.45, lag: 0.12, taper: 0.3, widest: 0.7 },
  uneven: [0.07, 0.05],
  born: 0.1,
  sunned: { drops: 0.1, runs: 0.2, specks: 0.45, stretch: 0.55, seconds: 3.5 },
  young: 0.55,
  patch: { waves: [29, 17, 31, -13], deep: 0.6 },
  cap: { from: -0.12, to: 0.42, edge: 0.2 },
  rim: { start: 0.08, full: 0.7, inner: 0.35, gain: 0.8 },
  cover: { middle: 0.12, cap: 0.88, rim: 0.4 },
  lens: { across: [0.75, 1.5], up: [0.75, 1.35], middle: 0.55, turn: 0.35, lift: 0.06, clear: 0.2 },
  shine: { glow: 0.03, sky: 0.7, street: [0.05, 0.028, 0.011] },
  street: {
    sky: 0.42, ground: 0.2, blue: [0.001, 0.008, 0.032],
    wall: [0.3, 0.165, 0.05], deck: [0.085, 0.058, 0.032], wet: [0.034, 0.024, 0.014], lit: [0.25, 1.4],
    lamps: [{ way: [-0.811, 0.585], colour: [1.9, 1.045, 0.361], every: 34 }, { way: [0.858, 0.513], colour: [1.5, 1.08, 0.63], every: 26 }],
    core: 0.085, halo: 0.3, dim: 0.2, reach: 9.5, apart: 10, wrap: 442, kmhPerMetre: 3.6,
  },
} as const;

const { speck, drop, run, pace, wind, uneven, born, young, patch, cap, rim, cover, lens, shine, street, sunned } = DROPS;

export const dropReach = (): number => 1 / (1 - (uneven[0] + uneven[1]) * Math.SQRT2);

export const dropTravel = (travel: number, speedKmh: number, dt: number): number => (travel + speedKmh / street.kmhPerMetre * dt) % street.wrap;

export const dropFlow = (flow: number, speedKmh: number, dt: number): number => (flow + (pace.down + speedKmh * pace.up) * dt) % pace.wrap;

export const soaked = (rain: number): number => rain * (2 - rain);

export const windAt = (speedKmh: number): number => smoothstep(wind.calm, wind.full, Math.abs(speedKmh));

export const windGlides = (now: number, speedKmh: number, dt: number): number => damp(now, windAt(speedKmh), 1 / wind.glide, dt);

export const dropShape = ({ longer }: Pick<Beads, 'longer'>, blows: number): { readonly long: number; readonly wide: number } => ({ long: 1 + longer * blows, wide: 1 / Math.sqrt(1 + longer * blows) });

export const dropRoom = ({ cell: [across, along], size: [, largest], longer }: Beads): readonly [number, number] => {
  const reach = largest * dropReach();
  return [reach * Math.hypot(1, wind.widest) / across, reach * (1 + longer) * (1 + wind.lag) / along];
};

const LAMPS = street.lamps.map(({ way, colour, every }) => `lampInDrop(look, ${vector(way)}, ${vector(colour)}, ${glsl(every)}, travel, fine)`).join(' + ');

const beads = (name: string, layer: Beads): string => {
  const { cell, seed, share, size, longer } = layer, flows = layer.pace > 0, room = dropRoom(layer).map((part) => part / size[1]);
  return `
Water ${name}(vec2 at, vec4 air, vec2 above, float density, float fine){
  vec2 grid = at / ${vector(cell)};
  float column = floor(grid.x);${flows ? `
  grid.y -= uGlassRain.y * ${glsl(layer.pace)} * (${glsl(pace.least)} + ${glsl(pace.step)} * floor(glassHash(vec2(column, ${glsl(seed)})) * ${glsl(pace.steps)}));` : ''}
  vec2 home = vec2(column, mod(floor(grid.y), ${glsl(pace.turns)}));
  vec3 dice = glassDice(home + ${glsl(seed)}), place = glassDice(home * 1.7 + ${glsl(seed + 3.1)});
  float born = smoothstep(0.0, ${glsl(born)}, density * ${glsl(share)} - dice.x), full = mix(${pair(size)}, dice.y * dice.y * dice.y)${flows ? ' * min(air.z, 1.0)' : ''};
  vec2 gap = (fract(grid) - 0.5 - (0.5 - full * ${vector(room)}) * (2.0 * place.xy - 1.0)) * ${vector(cell)};${flows ? `
  gap.x = gap.x * air.z + air.w * gap.y;` : ''}
  float longer = ${glsl(longer)} * mix(1.0, ${glsl(sunned.stretch)} * place.y * place.y, uGlassDry);
  vec2 off = airShape(vec2(dot(gap, vec2(air.y, -air.x)), dot(gap, air.xy)), full * mix(${glsl(young)}, 1.0, born), longer);
  return dropOf(off, ${flows ? 'dropBrim(off, place.z)' : 'length(off)'}, air, above, full, longer, born, place.z, fine);
}`;
};

export const WATER_GLSL = `
uniform float uGlassWind;
uniform float uGlassDry;
struct Water { vec2 at; float up; float brim; float solid; float key; float print; float streak; };
vec3 glassDice(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * vec3(43758.5453, 22578.1459, 19642.349)); }
float dropBrim(vec2 away, float key){
  float far = max(length(away), 0.001);
  vec2 side = away / far, bend = vec2(key, fract(key * 7.31)) * 2.0 - 1.0;
  float twice = dot(vec2(2.0 * side.x * side.y, side.x * side.x - side.y * side.y), bend);
  float thrice = dot(vec2((3.0 - 4.0 * side.y * side.y) * side.y, (4.0 * side.x * side.x - 3.0) * side.x), bend.yx);
  return far * (1.0 + ${glsl(uneven[0])} * twice + ${glsl(uneven[1])} * thrice);
}
vec2 airShape(vec2 off, float size, float longer){
  float stretch = 1.0 + longer * uGlassWind, lag = ${glsl(wind.lag)} * uGlassWind;
  off /= size;
  off.y /= stretch * (off.y > 0.0 ? 1.0 - lag : 1.0 + lag);
  off.x *= sqrt(stretch) * (1.0 + ${glsl(wind.taper)} * uGlassWind * max(-off.y, 0.0));
  return off;
}
float lightward(vec2 off, vec2 above, float ratio){
  vec2 slope = vec2(above.x * ratio, above.y);
  return dot(off, slope) * inversesqrt(dot(slope, slope) + 0.0001);
}
Water dropOf(vec2 off, float brim, vec4 air, vec2 above, float full, float longer, float born, float key, float fine){
  float stretch = 1.0 + longer * uGlassWind, narrow = sqrt(stretch), print = max(fine * narrow / (full * mix(${glsl(young)}, 1.0, born)), 0.0001);
  float solid = (1.0 - smoothstep(1.0 - min(print, 0.9) * 0.8, 1.0 + print * 0.8, brim)) * born * min(1.0, 1.4 / print);
  return Water(air.xy * off.y + vec2(air.y, -air.x) * off.x, lightward(off, above, stretch * narrow), brim, solid, key, print, 0.0);
}
${beads('specks', speck)}
${beads('drops', drop)}
Water runs(vec2 stream, vec4 air, vec2 above, float density, float fine){
  float lane = stream.x / ${glsl(run.cell)} + ${glsl(run.seed)}, home = floor(lane);
  vec3 own = glassDice(vec2(home, ${glsl(run.seed)}));
  float along = stream.y / ${glsl(run.length)} - uGlassRain.y * (${glsl(pace.least)} + ${glsl(pace.step)} * floor(own.x * ${glsl(pace.steps)})) + own.y * 7.0;
  float turn = mod(floor(along), ${glsl(pace.turns)}), part = fract(along);
  vec3 dice = glassDice(vec2(home, turn) + ${glsl(run.seed + 5)});
  float born = smoothstep(0.0, ${glsl(born)}, density * ${glsl(run.share)} - dice.x), full = mix(${pair(run.size)}, dice.y * dice.y) * min(air.z, 1.0), phase = own.z * 6.2832;
  float sway = (sin(stream.y * ${glsl(run.sway.wave)} + phase) + 0.5 * sin(stream.y * ${glsl(run.sway.wave * 2.3)} + phase * 3.0)) * ${glsl(run.sway.wide)} * (1.0 - ${glsl(run.sway.steady)} * uGlassWind);
  float aside = ((fract(lane) - 0.5) * ${glsl(run.cell)} - sway) * air.z * air.y, ahead = (part - ${glsl(run.head)}) * ${glsl(run.length)} / air.y;
  vec2 off = airShape(vec2(aside, ahead), full * mix(${glsl(young)}, 1.0, born), ${glsl(run.longer)});
  Water water = dropOf(off, length(off), air, above, full, ${glsl(run.longer)}, born, dice.z, fine);
  float past = clamp(-ahead / mix(${glsl(run.tail.calm)}, ${glsl(run.tail.windy)}, uGlassWind), 0.0, 1.0), alone = smoothstep(${pair(run.tail.alone)}, past), knot = stream.y * ${glsl(run.tail.beads)};
  float kept = clamp((glassHash(vec2(floor(knot), home + 0.5)) - mix(${pair([run.tail.whole, run.tail.gone])}, past)) * ${glsl(run.tail.swell)}, 0.0, 1.0);
  float slim = max(full * mix(${pair(run.tail.slim)}, past) * mix(1.0, kept, alone), 0.00001), print = fine / slim;
  vec2 bead = vec2(aside / slim, (fract(knot) * 2.0 - 1.0) * alone * ${glsl(run.tail.gap)});
  float brim = length(bead), trail = (1.0 - smoothstep(1.0 - min(print, 0.9) * 0.6, 1.0 + print * 0.7, brim)) * min(1.0, 1.4 / print) * born * step(ahead, 0.0) * mix(${pair(run.tail.solid)}, alone);
  if (trail > water.solid) water = Water(air.xy * bead.y + vec2(air.y, -air.x) * bead.x, lightward(bead, above, ${glsl(run.sheer)}), brim, trail, dice.z, print, 1.0);
  return water;
}
Water wetAt(vec2 at, float spread, vec2 sky, float density, float fine){
  float lean = spread * at.x, widen = exp(spread * (at.y - ${glsl(wind.level)}));
  vec4 air = vec4(vec2(lean, 1.0) * inversesqrt(1.0 + lean * lean), widen, lean);
  vec2 stream = vec2(at.x / widen, at.y), above = vec2(dot(sky, vec2(air.y, -air.x)), dot(sky, air.xy));
  density *= 1.0 + ${glsl(patch.deep)} * sin(dot(at, ${vector(patch.waves.slice(0, 2))})) * sin(dot(at, ${vector(patch.waves.slice(2))}));
  Water water = specks(at, air, above, density * mix(1.0, ${glsl(sunned.specks)}, uGlassDry), fine), next = drops(stream, air, above, density * mix(1.0, ${glsl(sunned.drops)}, uGlassDry), fine);
  if (next.solid > water.solid) water = next;
  next = runs(stream, air, above, density * mix(1.0, ${glsl(sunned.runs)}, uGlassDry), fine);
  if (next.solid > water.solid) water = next;
  return water;
}`;

export const DROPS_GLSL = `
vec3 lampInDrop(vec2 look, vec2 way, vec3 colour, float every, float travel, float fine){
  float far = max(dot(look, way), 0.04), turn = fract((${glsl(street.reach)} / far + travel) / every);
  vec2 gap = vec2(min(turn, 1.0 - turn) * every * far * far / ${glsl(street.reach)}, dot(look, vec2(-way.y, way.x)));
  float near = dot(gap, gap), sharp = ${glsl(street.core)} / fine;
  return colour * (sharp * sharp * exp(-near / (fine * fine)) + ${glsl(street.dim)} * exp(-near / ${glsl(street.halo ** 2)})) * smoothstep(0.05, 0.16, far);
}
vec3 streetInDrop(vec2 look, float travel, float night, float lit, float fine){
  float up = smoothstep(-0.03, 0.1, look.y), aside = abs(look.x);
  vec3 seen = mix(uGlassSky * ${glsl(street.ground)}, uGlassSky * ${glsl(street.sky)} + ${vector(street.blue)} * night, up);
  float wall = smoothstep(0.16, 0.42, -look.x) * up * (1.0 - smoothstep(0.75, 1.15, look.y + 0.25 * aside));
  float deck = smoothstep(0.3, 0.6, look.x) * up * (1.0 - smoothstep(0.6, 1.0, look.y + 0.2 * aside));
  float road = (1.0 - smoothstep(-0.35, 0.02, look.y)) * exp(-(look.x + 0.15) * (look.x + 0.15) * 6.9);
  return seen + night * (${vector(street.wall)} * (wall * lit) + ${vector(street.deck)} * deck + ${vector(street.wet)} * road + (${LAMPS}) * lit);
}
vec4 dropLight(Water water, vec3 way, vec3 shine){
  float edge = min(water.brim * water.brim, 1.0), other = fract(water.key * 57.31), lit = mix(${pair(street.lit)}, water.key * water.key);
  float dark = smoothstep(${glsl(cap.from)}, ${glsl(cap.to)}, water.up + ${glsl(cap.edge)} * edge), bright = smoothstep(${glsl(rim.start)}, ${glsl(rim.full)}, -water.up) * mix(${glsl(rim.inner)}, 1.0, edge);
  vec2 look = way.xy * ${glsl(lens.turn)} + vec2(0.0, ${glsl(lens.lift)}) - water.at * mix(${glsl(lens.middle)}, 1.0, edge) * vec2(mix(${pair(lens.across)}, water.key), mix(${pair(lens.up)}, other));
  vec3 seen = streetInDrop(look, uGlassRain.z + water.key * ${glsl(street.apart)}, uGlassRain.w, lit, max(${glsl(street.core)}, 0.6 * water.print)) * (${glsl(lens.clear)} * (1.0 - dark));
  return vec4(seen + (shine + ${vector(shine.street)} * (uGlassRain.w * lit)) * (${glsl(rim.gain)} * bright), mix(mix(${glsl(cover.middle)}, ${glsl(cover.rim)}, bright), ${glsl(cover.cap)}, dark));
}`;
