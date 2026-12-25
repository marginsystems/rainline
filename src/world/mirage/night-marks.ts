import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as glsl, glslVector as vec } from './glsl.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { arcade, block, lettering, MARK_KIND, panel, polygon, sweep, type Flat, type MarkFrame, type Opening, type Paint } from './mark-shapes.ts';
import { standBeside } from './retaining.ts';
import { raiseRoofSigns } from './roof-signs.ts';
import { Solid, type Triple } from './solid.ts';
import { standAt } from './tower.ts';

export const NIGHT_MARKS = {
  shownFrom: 0.02,
  lights: [0.5, 0.95],
  daylight: 0.5,
  campanile: {
    station: 1158, lateral: 54, turn: -0.38, foot: 4, half: 3.8, warm: 0.4,
    shaft: 43.4, corner: [1, 0.2], courses: [13, 23.5, 34], ledges: { course: [0.32, 0.4], shaft: [0.55, 0.8], clock: [0.5, 1], belfry: 0.7 },
    clock: [44.2, 50.6], dial: 4.7, dialOut: 0.14,
    belfry: [51.6, 60.2], sill: 53, opening: { wide: 1.75, spring: 57.1, apart: 1.55 }, thick: 0.8, bell: [[1.1, 54.6], [0.86, 55.2], [0.7, 56.1], [0.52, 56.8], [0.1, 57]],
    crown: 61.5, pinnacle: [0.7, 1.6, 0.15], drum: [2.75, 65.2], eaves: 0.3, spire: 75.4, finial: 2.2,
    lamps: { shaft: [31, 0.52], clock: [42.8, 0.54], belfry: [50.8, 0.46], crown: [61, 0.36], spire: [61.5, 0.34] },
  },
  dome: {
    station: 1110, lateral: 57, foot: 5, half: 9.4, body: 31, eaves: [0.5, 0.8], drum: [6.5, 33.4, 42.2], round: 41.8, windows: 8, window: [1.25, 35, 38.6], columns: 16, column: [0.36, 0.34], cornice: [0.85, 0.5],
    rise: 8.4, bend: 0.44, steps: 11, lantern: [1.35, 54.6], lights: [0.27, 0.8, 0.6], cap: 57.2, cross: 60, warm: 0.12,
    lamps: { body: [22, 0.3], roof: [31, 0.26], drum: [32.2, 0.5], shell: [41.2, 0.52], lantern: [50.1, 0.58], cap: [51.1, 0.32] },
  },
  keep: { station: 956, lateral: 53, turn: -0.42, foot: 2, half: 4.7, body: 42.4, corbel: [0.75, 1.5, 0.42, 9], top: 45.6, merlon: [1.25, 1.7, 0.6], merlons: 4, warm: 0.85, slits: [[-1.6, 24], [1.7, 31], [-0.2, 37.4]], slit: [0.32, 1.9], lamps: { body: [26.5, 0.68], crown: [37.4, 0.46] } },
  hotel: {
    front: [476.5, 226.56], back: [491.47, 232.08], sheet: { inset: 0.75, low: 20.4, high: 28.9, out: 0.09 },
    words: [{ word: 'HOTEL', low: 25.05 }, { word: 'MAREA', low: 21.35 }], tall: 2.95, gap: 0.24, out: 0.36, deep: 0.24,
    halo: { wide: [1.5, 1.9], gain: 0.45, fall: 1.35 }, ground: [0.13, 0.038, 0.028], border: [0.3, 0.12], line: [0.5, 0.45, 0.36],
  },
  crosses: { at: [946.7, 1039.5, 1131.5, 1223.7], lateral: 20.1, y: 5.75, size: 1.3, bar: 0.44, deep: 0.16, frame: [0.8, 0.95], arm: [0.05, 0.7, 0.2] },
  paints: { lime: [0.62, 0.57, 0.49], white: [0.7, 0.665, 0.6], rough: [0.46, 0.4, 0.32], tile: [0.34, 0.17, 0.105], copper: [0.205, 0.262, 0.232], bronze: [0.2, 0.14, 0.08], iron: [0.05, 0.052, 0.055], letter: [0.8, 0.77, 0.7] },
  flood: { cream: [1.12, 0.99, 0.78], amber: [1.16, 0.86, 0.54], fall: 9.5, base: 1.4, facing: [0.94, 1.05, 0.07, 1.5], lamps: 3.8, cone: [0.7, 0.42], level: [0.42, 0.95], melts: [1.5, 8.5] },
  inside: [0.46, 0.27, 0.12],
  glass: { tint: [1.25, 0.86, 0.5], drum: 0.12, lantern: 0.62, slit: 0.3 },
  dial: { face: [0.74, 0.66, 0.52], ring: [0.86, 0.95], ticks: [0.66, 0.8], tick: 0.028, hours: 9.62, hour: [0.5, 0.075], minute: [0.76, 0.05], tail: 0.14, ink: 0.05, paper: [0.62, 0.58, 0.5], rim: [0.08, 0.06, 0.04] },
  letter: { glow: [0.3, 0.225, 0.135], side: 0.16, uneven: [0.72, 0.56], paint: 0.5 },
  cross: [0.008, 0.16, 0.03],
  courses: { high: 0.46, long: 0.95, joint: 0.26, tone: [0.82, 0.36], melts: [0.07, 0.34] },
  stain: [0.6, 0.72],
  ribs: 16,
  rib: [0.8, 0.5],
  shade: 0.42,
  roughness: 0.82,
} as const;

const { paints: PAINTS, campanile: TOWER, dome: DOME, keep: KEEP, hotel: HOTEL, crosses: CROSSES, glass: GLASS } = NIGHT_MARKS, QUARTERS = [0, 1, 2, 3] as const, FRONTS = [0, 1, 3] as const, SIDES = [-1, 1] as const;
const DISC: readonly Flat[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]], PANE: readonly Flat[] = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];

type Lamps = readonly [number, number];

const lit = (kind: keyof typeof MARK_KIND, colour: Triple, [foot, flood]: Lamps, warm: number): Paint => ({ kind: MARK_KIND[kind], colour, foot, flood, warm });
const pane = (flood: number): Paint => ({ kind: MARK_KIND.window, colour: PAINTS.iron, flood });

function frameAt(track: Track, solid: Solid, station: number, lateral: number, turn: number): MarkFrame {
  const { yaw, stand } = standBeside(track, station, lateral), [x, z] = stand.at(0, 0);
  return { solid, stand: standAt(x, z, yaw + turn), key: [Math.sin(yaw + turn), Math.cos(yaw + turn)] };
}

function ledge(frame: MarkFrame, half: number, y: number, high: number, paint: Paint): void {
  block(frame, [0, y + high / 2, 0], [half * 2, high, half * 2], paint);
}

function finial(frame: MarkFrame, low: number, tall: number): void {
  const paint = lit('iron', PAINTS.bronze, [low - 4, 0.6], 0);
  block(frame, [0, low + tall / 2, 0], [0.14, tall, 0.14], paint);
  block(frame, [0, low + tall * 0.66, 0], [tall * 0.46, 0.14, 0.14], paint);
}

function raiseCampanile(track: Track, solid: Solid): void {
  const { half, foot, shaft, corner: [wide, proud], courses, ledges, clock, dial, dialOut, belfry, sill, opening, thick, crown, pinnacle, drum, eaves, spire, warm, lamps } = TOWER, frame = frameAt(track, solid, TOWER.station, TOWER.lateral, TOWER.turn);
  const body = lit('stone', PAINTS.lime, lamps.shaft, warm), upper = lit('stone', PAINTS.white, lamps.clock, warm), high = lit('stone', PAINTS.white, lamps.belfry, warm), edge = half - wide / 2 + proud, middle = (clock[0] + clock[1]) / 2;
  block(frame, [0, (foot + shaft) / 2, 0], [half * 2, shaft - foot, half * 2], body);
  for (const x of SIDES) for (const z of SIDES) block(frame, [x * edge, (foot + shaft) / 2, z * edge], [wide, shaft - foot, wide], body);
  for (const y of courses) ledge(frame, half + ledges.course[0], y, ledges.course[1], body);
  ledge(frame, half + ledges.shaft[0], shaft, ledges.shaft[1], body);
  block(frame, [0, middle, 0], [half * 2, clock[1] - clock[0], half * 2], upper);
  for (const quarter of FRONTS) panel(frame, quarter, [-dial / 2, dial / 2], [middle - dial / 2, middle + dial / 2], half + dialOut, { ...upper, kind: MARK_KIND.clock }, DISC);
  ledge(frame, half + ledges.clock[0], clock[1], ledges.clock[1], upper);
  const openings = SIDES.map((side): Opening => ({ at: side * opening.apart, wide: opening.wide, spring: opening.spring }));
  for (const quarter of QUARTERS) arcade(frame, quarter, half, belfry, openings, sill, thick, high);
  sweep(frame, TOWER.bell, lit('iron', PAINTS.bronze, [sill, 1], 0), 18);
  ledge(frame, half + ledges.belfry, belfry[1], crown - belfry[1], high);
  for (const x of SIDES) for (const z of SIDES) block(frame, [x * (half + pinnacle[2]), crown + pinnacle[1] / 2, z * (half + pinnacle[2])], [pinnacle[0], pinnacle[1], pinnacle[0]], high);
  sweep(frame, [[drum[0], crown], [drum[0], drum[1]]], lit('stone', PAINTS.white, lamps.crown, warm), 8, 8, false);
  sweep(frame, [[drum[0] + eaves, drum[1]], [drum[0] + eaves, drum[1] + eaves], [0.1, spire]], lit('roof', PAINTS.copper, lamps.spire, warm), 8, 8, false);
  finial(frame, spire - 0.2, TOWER.finial);
}

function raiseDome(track: Track, solid: Solid): void {
  const { half, foot, body, eaves, drum: [radius, low, high], round, windows, window: [wide, sill, spring], columns, column: [broad, proud], cornice, rise, bend, steps, lantern: [slim, tip], lights, cap, cross, warm, lamps } = DOME, frame = frameAt(track, solid, DOME.station, DOME.lateral, 0), top = high + cornice[1] + rise;
  const wall = lit('stone', PAINTS.lime, lamps.body, warm), pale = lit('stone', PAINTS.white, lamps.drum, warm), light = lit('stone', PAINTS.white, lamps.lantern, warm), around = (angle: number, side: number, out: number, y: number): Triple => [Math.sin(angle) * out + Math.cos(angle) * side, y, Math.cos(angle) * out - Math.sin(angle) * side];
  block(frame, [0, (foot + body) / 2, 0], [half * 2, body - foot, half * 2], wall);
  ledge(frame, half + eaves[0], body, eaves[1], wall);
  sweep(frame, [[(half + eaves[0]) * Math.SQRT2, body + eaves[1]], [(radius + 0.2) * Math.SQRT2, low]], lit('roof', PAINTS.tile, lamps.roof, 0.6), 4, 24, false);
  sweep(frame, [[radius, low], [radius, high]], pale, undefined, round);
  for (let k = 0; k < columns; k++) {
    const angle = (k + 0.5) / columns * Math.PI * 2, face = radius + proud, back = radius - 0.1, at = (side: number, out: number, y: number): Triple => around(angle, side, out, y);
    polygon(frame, [at(-broad, face, low), at(broad, face, low), at(broad, face, high), at(-broad, face, high)], [[0, low], [broad * 2, low], [broad * 2, high], [0, high]], pale);
    for (const side of SIDES) polygon(frame, [at(side * broad, side < 0 ? back : face, low), at(side * broad, side < 0 ? face : back, low), at(side * broad, side < 0 ? face : back, high), at(side * broad, side < 0 ? back : face, high)], [[0, low], [proud, low], [proud, high], [0, high]], pale);
  }
  const arch: readonly Flat[] = [[-0.5, sill], [0.5, sill], [0.5, spring], [0.35, spring + wide * 0.36], [0, spring + wide / 2], [-0.35, spring + wide * 0.36], [-0.5, spring]];
  for (let k = 0; k < windows; k++) polygon(frame, arch.map(([side, y]) => around(k / windows * Math.PI * 2, side * wide, radius + 0.05, y)), arch.map(([side, y]): Flat => [side, (y - sill) / (spring - sill)]), pane(GLASS.drum));
  sweep(frame, [[radius + 0.1, high - cornice[1]], [radius + cornice[0], high], [radius + cornice[0], high + cornice[1]], [radius + 0.1, high + cornice[1] + 0.05]], pale, undefined, 1, false);
  sweep(frame, Array.from({ length: steps + 1 }, (_, i): Flat => [(radius + 0.1) * Math.cos(i / steps * Math.PI * bend), top - rise + rise * Math.sin(i / steps * Math.PI * bend) / Math.sin(Math.PI * bend)]), lit('roof', PAINTS.copper, lamps.shell, warm), undefined, NIGHT_MARKS.ribs);
  sweep(frame, [[slim + 0.35, top - 0.25], [slim + 0.35, top + 0.3], [slim, top + 0.3], [slim, tip]], light, 8, 8, false);
  for (let k = 0; k < 8; k++) {
    const at = (side: number, y: number): Triple => around((k + 1) / 8 * Math.PI * 2, side, slim * Math.cos(Math.PI / 8) + 0.04, y);
    polygon(frame, [at(-lights[0], top + lights[1]), at(lights[0], top + lights[1]), at(lights[0], tip - lights[2]), at(-lights[0], tip - lights[2])], PANE, pane(GLASS.lantern));
  }
  sweep(frame, [[slim + 0.3, tip], [slim * 0.95, tip + 0.9], [slim * 0.4, cap - 0.5], [0.08, cap]], lit('roof', PAINTS.copper, lamps.cap, warm), 24, 8);
  finial(frame, cap - 0.1, cross - cap);
}

function raiseKeep(track: Track, solid: Solid): void {
  const { half, foot, body, corbel: [proud, tall, broad, count], top, merlon: [length, height, deep], merlons, warm, slits, slit, lamps } = KEEP, frame = frameAt(track, solid, KEEP.station, KEEP.lateral, KEEP.turn), wall = lit('stone', PAINTS.rough, lamps.body, warm), crown = lit('stone', PAINTS.rough, lamps.crown, warm), wide = half + proud;
  block(frame, [0, (foot + body) / 2, 0], [half * 2, body - foot, half * 2], wall);
  for (let k = 0; k < count; k++) for (const side of SIDES) {
    const run = (k / (count - 1) - 0.5) * (half * 2 - 0.6), out = side * (half + proud / 2);
    block(frame, [run, body - tall / 2, out], [broad, tall, proud], crown);
    block(frame, [out, body - tall / 2, run], [proud, tall, broad], crown);
  }
  block(frame, [0, (body + top) / 2, 0], [wide * 2, top - body, wide * 2], crown);
  for (let k = 0; k < merlons; k++) for (const side of SIDES) {
    const run = (k / (merlons - 1) - 0.5) * (wide * 2 - length), out = side * (wide - deep / 2);
    block(frame, [run, top + height / 2, out], [length, height, deep], crown);
    if (k > 0 && k < merlons - 1) block(frame, [out, top + height / 2, run], [deep, height, length], crown);
  }
  for (const quarter of FRONTS) for (const [x, y] of slits) panel(frame, quarter, [x - slit[0], x + slit[0]], [y, y + slit[1]], half + 0.05, pane(GLASS.slit), PANE);
}

export function hotelFrame(solid: Solid): MarkFrame & { readonly half: number } {
  const { front: [ax, az], back: [bx, bz], sheet } = HOTEL, yaw = Math.atan2(bz - az, ax - bx);
  return { solid, stand: standAt((ax + bx) / 2, (az + bz) / 2, yaw), key: [Math.sin(yaw), Math.cos(yaw)], half: Math.hypot(bx - ax, bz - az) / 2 - sheet.inset };
}

function hangHotel(solid: Solid): Flat[] {
  const { sheet: { low: foot, high, out: gapped }, words, tall, gap, out, deep, ground } = HOTEL, frame = hotelFrame(solid), { half } = frame;
  polygon(frame, [[-half, foot, gapped], [half, foot, gapped], [half, high, gapped], [-half, high, gapped]], [[-half, foot], [half, foot], [half, high], [-half, high]], lit('wall', ground, [0, 0], 0));
  return words.flatMap(({ word, low }) => lettering(frame, word, { middle: 0, low, tall, gap, out, deep }, lit('letter', PAINTS.letter, [0, 1], 0), lit('letter', PAINTS.letter, [0, 0], 0)));
}

function hangCrosses(track: Track, solid: Solid): void {
  const { at, lateral, y, size, bar, deep, frame: [thin, short], arm: [rod, reach, above] } = CROSSES, iron = lit('iron', PAINTS.iron, [0, 0], 0), green = lit('cross', PAINTS.iron, [0, 1], 0), rest = (size - bar) / 2;
  for (const station of at) {
    const { stand, yaw } = standBeside(track, station, lateral), frame: MarkFrame = { solid, stand, key: [Math.sin(yaw), Math.cos(yaw)] };
    for (const side of SIDES) for (const [middle, long, high] of [[0, size, bar], [(bar + rest) / 2, bar, rest], [-(bar + rest) / 2, bar, rest]] as const) {
      const x = side * deep / 2, first = side * long / 2, low = y + middle - high / 2, top = low + high;
      polygon(frame, [[x, low, first], [x, low, -first], [x, top, -first], [x, top, first]], DISC, green);
    }
    block(frame, [0, y, 0], [deep * thin, bar * short, size * short], iron);
    block(frame, [0, y, 0], [deep * thin, size * short, bar * short], iron);
    block(frame, [0, y + size * above, -(size + reach) / 2], [rod, rod, reach], iron);
  }
}

export interface MarkPlan {
  readonly solid: Solid;
  readonly letters: readonly Flat[];
}

export function planMarks(track: Track): MarkPlan {
  const solid = new Solid();
  raiseCampanile(track, solid);
  raiseDome(track, solid);
  raiseKeep(track, solid);
  const letters = hangHotel(solid);
  hangCrosses(track, solid);
  raiseRoofSigns(solid);
  return { solid, letters };
}

const { flood: FLOOD, dial: DIAL, courses: COURSES, letter: LETTER, stain: STAIN, rib: RIB } = NIGHT_MARKS, is = (...kinds: readonly (keyof typeof MARK_KIND)[]): string => kinds.map((kind) => `kind == ${MARK_KIND[kind]}`).join(' || '), pair = (values: readonly number[]): string => values.map(glsl).join(', ');

export const MARK_GLSL = `varying vec4 vMark;
varying vec2 vMarkAt;
varying vec3 vMarkWay;
float markHash(vec2 p){ return fract(sin(dot(p, vec2(27.17, 113.7))) * 9341.53); }
float markNoise(vec2 p){
  vec2 cell = floor(p), inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(markHash(cell), markHash(cell + vec2(1.0, 0.0)), inside.x), mix(markHash(cell + vec2(0.0, 1.0)), markHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}
float under(float edge, float soft, float at){ return 1.0 - smoothstep(edge - soft, edge + soft, at); }
float clockHand(vec2 at, float turn, vec2 size, float soft){
  vec2 along = vec2(sin(turn), cos(turn));
  float far = dot(at, along);
  return under(size.y, soft, abs(at.x * along.y - at.y * along.x)) * smoothstep(-${glsl(DIAL.tail)} - soft, soft - ${glsl(DIAL.tail)}, far) * under(size.x, soft, far);
}`;

const markFragment = (letters: readonly Flat[], half: number): string => `float markOn = smoothstep(${pair(NIGHT_MARKS.lights)}, uTurn), metres = max(length(dFdx(vMirage)), length(dFdy(vMirage)));
int kind = int(vMark.z + 0.5);
bool carved = ${is('stone', 'clock')};
float beside = ${is('clock')} ? vMarkAt.x * ${glsl(TOWER.dial / 2)} : vMarkAt.x;
float stain = markNoise(vec2(beside * 0.55 + vMark.x, vMirage.y * 0.11)) * 0.6 + markNoise(vec2(beside * 1.9, vMirage.y * 0.7 + vMark.x)) * 0.4;
if (carved) {
  float row = floor(vMirage.y / ${glsl(COURSES.high)}), along = beside / ${glsl(COURSES.long)} + 0.5 * mod(row, 2.0);
  vec2 rim = abs(fract(vec2(along, vMirage.y / ${glsl(COURSES.high)})) - 0.5);
  float block = (${glsl(COURSES.tone[0])} + ${glsl(COURSES.tone[1])} * markHash(vec2(row, floor(along)))) * (1.0 - ${glsl(COURSES.joint)} * max(smoothstep(0.47, 0.5, rim.x), smoothstep(0.43, 0.5, rim.y)));
  diffuseColor.rgb *= mix(1.0, block, 1.0 - smoothstep(${pair(COURSES.melts)}, metres));
}
if (${is('roof')}) diffuseColor.rgb *= ${glsl(RIB[0])} + ${glsl(RIB[1])} * smoothstep(0.36, 0.48, abs(fract(vMarkAt.x) - 0.5));
if (carved || ${is('roof', 'wall')}) diffuseColor.rgb *= ${glsl(STAIN[0])} + ${glsl(STAIN[1])} * stain;
float lift = max(vMirage.y - vMark.x, 0.0), lane = (fract(beside / ${glsl(FLOOD.lamps)}) - 0.5) * ${glsl(FLOOD.lamps)}, spread = ${glsl(FLOOD.cone[0])} + ${glsl(FLOOD.cone[1])} * lift;
float cone = carved ? mix(${glsl(FLOOD.level[0])} + ${glsl(FLOOD.level[1])} * exp(-lane * lane / (spread * spread)), 1.0, smoothstep(${pair(FLOOD.melts)}, lift)) : 1.0;
vec3 beam = mix(${vec(FLOOD.cream)}, ${vec(FLOOD.amber)}, vMark.w) * vMark.y * cone * clamp(${glsl(FLOOD.facing[0])} - ${glsl(FLOOD.facing[1])} * normalize(vMarkWay).y, ${glsl(FLOOD.facing[2])}, ${glsl(FLOOD.facing[3])}) * (1.0 - exp(-lift * ${glsl(FLOOD.base)})) * exp(-lift / ${glsl(FLOOD.fall)});
if (carved || ${is('roof', 'iron')}) totalEmissiveRadiance += diffuseColor.rgb * (gl_FrontFacing ? beam : ${vec(NIGHT_MARKS.inside)}) * markOn;
if (${is('window')}) totalEmissiveRadiance += ${vec(GLASS.tint)} * vMark.y * (0.9 - 0.45 * abs(vMarkAt.y - 0.4)) * (1.0 - 0.6 * smoothstep(0.02, 0.09, 0.1 - abs(vMarkAt.x)) * (1.0 - smoothstep(0.05, 0.2, metres))) * markOn;
if (${is('clock')}) {
  float soft = max(length(fwidth(vMarkAt)) * 0.7, 0.004), away = length(vMarkAt), bearing = atan(vMarkAt.x, vMarkAt.y) / 6.2831853, disc = under(${glsl(DIAL.ring[0])}, soft, away), rim = under(${glsl(DIAL.ring[1])}, soft, away) * (1.0 - disc);
  float tick = under(${glsl(DIAL.tick)}, soft, abs(fract(bearing * 12.0 + 0.5) - 0.5) / 12.0 * 6.2831853 * away) * (1.0 - under(${glsl(DIAL.ticks[0])}, soft, away)) * under(${glsl(DIAL.ticks[1])}, soft, away);
  float ink = max(tick, max(clockHand(vMarkAt, ${glsl(DIAL.hours / 12 * Math.PI * 2)}, vec2(${pair(DIAL.hour)}), soft), clockHand(vMarkAt, ${glsl(DIAL.hours % 1 * Math.PI * 2)}, vec2(${pair(DIAL.minute)}), soft)));
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, ${vec(DIAL.rim)}, rim), mix(${vec(DIAL.paper)}, vec3(${glsl(DIAL.ink)}), ink), disc);
  totalEmissiveRadiance = mix(totalEmissiveRadiance, ${vec(DIAL.face)} * (1.0 - 0.28 * away * away) * (1.0 - 0.94 * ink) * markOn, disc) * (1.0 - 0.75 * rim);
}
if (${is('letter')}) {
  diffuseColor.rgb *= mix(1.0, ${glsl(LETTER.paint)}, markOn);
  totalEmissiveRadiance += ${vec(LETTER.glow)} * mix(${glsl(LETTER.side)}, 1.0, vMark.y) * (${glsl(LETTER.uneven[0])} + ${glsl(LETTER.uneven[1])} * stain) * markOn;
}
if (${is('sign')}) {
  totalEmissiveRadiance += diffuseColor.rgb * vMark.y * (${glsl(LETTER.uneven[0])} + ${glsl(LETTER.uneven[1])} * stain) * markOn;
  diffuseColor.rgb *= ${glsl(LETTER.paint)};
}
if (${is('cross')}) totalEmissiveRadiance += ${vec(NIGHT_MARKS.cross)} * markOn;
if (${is('wall')}) {
  vec2 edge = min(vMarkAt - vec2(${pair([-half, HOTEL.sheet.low])}), vec2(${pair([half, HOTEL.sheet.high])}) - vMarkAt), near = vec2(0.0);
  float border = min(edge.x, edge.y), soft = metres * 0.7 + 0.01, halo = 0.0;
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vec(HOTEL.line)}, (1.0 - under(${glsl(HOTEL.border[0])}, soft, border)) * under(${glsl(HOTEL.border[0] + HOTEL.border[1])}, soft, border));
${letters.map((at) => `  near = (vMarkAt - vec2(${pair(at)})) / vec2(${pair(HOTEL.halo.wide)});\n  halo += exp(-dot(near, near) * ${glsl(HOTEL.halo.fall)});`).join('\n')}
  totalEmissiveRadiance += diffuseColor.rgb * ${vec(LETTER.glow)} * halo * ${glsl(HOTEL.halo.gain)} * markOn;
}`;

const LIT = `float markDark = smoothstep(${pair(NIGHT_MARKS.lights)}, uTurn), markOpen = mix(${glsl(NIGHT_MARKS.daylight)}, 1.0, markDark);
reflectedLight.directDiffuse *= markOpen;
reflectedLight.directSpecular *= markOpen;
#if defined( RE_IndirectDiffuse )
  irradiance *= mix(${glsl(NIGHT_MARKS.daylight)}, ${glsl(NIGHT_MARKS.shade)}, markDark);
  iblIrradiance *= markOpen;
#endif`;

export function markMaterial(shared: MirageUniforms, letters: readonly Flat[]): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: NIGHT_MARKS.roughness, side: THREE.DoubleSide }), shared, 'night-marks', {
    family: 'marks', world: 'night', vertex: { declare: 'attribute vec4 aTag;\nvarying vec4 vMark;\nvarying vec2 vMarkAt;\nvarying vec3 vMarkWay;', body: 'vMark = aTag;\nvMarkAt = uv;\nvMarkWay = normal;' }, declare: MARK_GLSL, fragment: markFragment(letters, hotelFrame(new Solid()).half), lit: LIT,
  });
}

export const buildNightMarks: LandmarkMaker = ({ track, shared }) => {
  const group = new THREE.Group(), { solid, letters } = planMarks(track), mesh = new THREE.Mesh(solid.geometry(), markMaterial(shared, letters));
  mesh.name = 'night-marks';
  mesh.frustumCulled = false;
  group.add(mesh);
  return {
    group,
    update({ night }) {
      group.visible = night > NIGHT_MARKS.shownFrom;
    },
  };
};
