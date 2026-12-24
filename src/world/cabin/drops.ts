import { glsl, pair, vector } from './glsl.ts';

export const DROPS = {
  sizes: [{ cell: [0.0118, 0.0182], seed: 0, share: 0.74 }, { cell: [0.0245, 0.0371], seed: 31, share: 0.44 }],
  radius: [0.09, 0.33],
  tall: [0.88, 1.08],
  uneven: [0.12, 0.08],
  born: 0.12,
  cover: { middle: 0.22, brim: 0.4 },
  trail: { cover: 0.16, shine: 0.4, from: -1, to: -0.35 },
  brim: { from: 0.55, to: 0.95, above: 0.06, below: 1, tilt: 0.5, gain: 1.3, least: 0.02 },
  lens: { across: [0.75, 1.5], up: [0.75, 1.35], middle: 0.55, turn: 0.35, lift: 0.06, clear: 0.42 },
  glint: { glow: 0.03, sky: 0.7, gain: 1.6, at: [-0.3, 0.42], size: 0.3 },
  street: {
    sky: 0.42, ground: 0.2, blue: [0.001, 0.008, 0.032],
    wall: [0.3, 0.165, 0.05], deck: [0.085, 0.058, 0.032], wet: [0.034, 0.024, 0.014], lit: [0.25, 1.4],
    lamps: [{ way: [-0.811, 0.585], colour: [1.9, 1.045, 0.361], every: 34 }, { way: [0.858, 0.513], colour: [1.5, 1.08, 0.63], every: 26 }],
    core: 0.085, halo: 0.3, dim: 0.2, reach: 9.5, apart: 10, wrap: 442, kmhPerMetre: 3.6,
  },
} as const;

export const dropReach = (): number => 1 / (1 - DROPS.uneven[0] - DROPS.uneven[1]);

export const dropTravel = (travel: number, speedKmh: number, dt: number): number => (travel + speedKmh / DROPS.street.kmhPerMetre * dt) % DROPS.street.wrap;

const { radius, tall, uneven, born, cover, trail, brim, lens, glint, street } = DROPS;

const LAMPS = street.lamps.map(({ way, colour, every }) => `lampInDrop(look, ${vector(way)}, ${vector(colour)}, ${glsl(every)}, travel, fine)`).join(' + ');

export const BEADS_GLSL = `
float dropBrim(vec2 away, float key){
  float far = max(length(away), 0.001), phase = key * 40.0;
  vec2 side = away / far;
  float twice = dot(vec2(2.0 * side.x * side.y, side.x * side.x - side.y * side.y), vec2(cos(phase), sin(phase)));
  float thrice = dot(vec2((3.0 - 4.0 * side.y * side.y) * side.y, (4.0 * side.x * side.x - 3.0) * side.x), vec2(cos(phase * 2.3), sin(phase * 2.3)));
  return far * (1.0 + ${glsl(uneven[0])} * twice + ${glsl(uneven[1])} * thrice);
}
vec4 bead(vec2 at, vec2 cell, float seed, float density){
  vec2 grid = at / cell, home = floor(grid);
  float pick = glassHash(home + seed), grow = glassHash(home * 1.7 + seed + 3.1), key = glassHash(home + seed + 13.7), slim = mix(${pair(tall)}, glassHash(home + seed + 5.1)), born = smoothstep(0.0, ${glsl(born)}, density - pick);
  float full = mix(${pair(radius)}, grow * grow), radius = full * mix(0.55, 1.0, born), print = max(fwidth(grid.y), 0.0001) / radius;
  vec2 room = 0.5 - full * ${glsl(dropReach())} * vec2(1.0, 1.0 / slim), centre = 0.5 + room * (2.0 * vec2(glassHash(home + seed + 7.3), glassHash(home + seed + 11.9)) - 1.0);
  vec2 away = (fract(grid) - centre) / radius * vec2(1.0, slim);
  return vec4(away, (1.0 - smoothstep(1.0 - min(print, 0.9) * 0.8, 1.0 + print * 0.8, dropBrim(away, key))) * born * min(1.0, 1.4 / print), key);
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
vec4 dropLight(vec4 drop, float print, float trail, vec3 way, vec3 shine){
  float brink = dropBrim(drop.xy, drop.w), other = fract(drop.w * 57.31), lit = mix(${pair(street.lit)}, drop.w * drop.w), bend = mix(${glsl(lens.middle)}, 1.0, min(brink * brink, 1.0));
  vec2 look = way.xy * ${glsl(lens.turn)} + vec2(0.0, ${glsl(lens.lift)}) - drop.xy * bend * vec2(mix(${pair(lens.across)}, drop.w), mix(${pair(lens.up)}, other));
  float edge = smoothstep(${glsl(brim.from)}, ${glsl(brim.to)}, brink), below = mix(${glsl(brim.above)}, ${glsl(brim.below)}, smoothstep(-${glsl(brim.tilt)}, ${glsl(brim.tilt)}, -drop.y));
  vec3 seen = streetInDrop(look, uGlassRain.z + drop.w * ${glsl(street.apart)}, uGlassRain.w, lit, max(${glsl(street.core)}, 0.6 * print)) * ${glsl(lens.clear)};
  seen += (shine * ${glsl(brim.gain)} + ${glsl(brim.least)}) * (edge * below);
  seen += shine * (${glsl(glint.gain)} * (1.0 - smoothstep(0.0, ${glsl(glint.size)}, length(drop.xy - ${vector(glint.at)}))));
  return vec4(mix(seen, shine * ${glsl(trail.shine)}, trail), mix(mix(${glsl(cover.middle)}, ${glsl(cover.brim)}, edge), ${glsl(trail.cover)}, trail));
}`;
