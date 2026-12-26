import { clamp, mod, smoothstep } from '../../../sim/math.ts';
import { COURSE_METRES, JUMP, STATION } from '../../../sim/mirage/course.ts';
import { planRaceLine } from '../../../sim/mirage/race-line.ts';
import { GORE, SKY } from '../../../sim/mirage/sky-way.ts';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { ROAD, SOFT_GRAIN } from '../road-material.ts';
import { flatFill } from './day-fill.ts';
import { BAKE, BLAZE } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export const ROAD_LINE = { reach: [-12, 48], step: 6, corner: [0.0012, 0.0075], easy: 0.16, landing: { from: -4, full: 6, until: 26, gone: 72 }, blend: 12 } as const;

export const ROAD_WEAR = {
  deckUntil: STATION.shoreFrom - 0.01,
  lane: 4.45,
  strip: { wide: 4.6, shift: 2.42, tone: 0.06, run: 113, drift: 0.07 },
  broad: { across: [0.043, -0.019], along: [0.0137, 0.031], blur: 3.6, middle: 0.399, gain: 5.6, tone: 0.06, rough: 0.07 },
  grain: { middle: 0.228, tone: [0.5, -0.72], range: [-0.7, 1.1], seen: [0.05, 0.6] },
  far: { from: 5, gone: 26, tone: 0.88, rough: 0.8, shine: [0.56, 0.78], film: 0.06 },
  sway: { run: 29, wide: 0.7 },
  traffic: { wide: 2.5, dark: 0.08, smooth: 0.07 },
  wheel: { away: 0.92, wide: 0.5, run: 67, least: 0.4, dark: 0.13, smooth: 0.13, flat: 0.8 },
  oil: { wide: 0.34, run: 17, broken: [0.22, 0.8], dark: 0.12, smooth: 0.08 },
  rubber: { wide: 1.7, dark: 0.17, smooth: 0.12 },
  marks: { runs: [43, 71], apart: 0.8, wide: 0.18, soft: 0.07, stray: 2.8, drift: 1.9, dark: 0.46, share: 0.97, wet: 0.35, torn: [0.86, 0.3], begin: 0.12 },
  patch: { every: 97, share: 0.5, half: [0.13, 0.36], ragged: 1.2, soft: 0.3, tones: [0.82, 1.08], bright: 0.34, smooth: 0.05 },
  joint: { sway: 0.07, run: 9, shut: 0.024, sealed: 0.075, runs: 53, from: [0.5, 0.58], faint: 0.5, patchy: 5.7 },
  crack: { runs: [19, 5.3], sway: [1.1, 0.28], stray: 1.4, on: 41, from: [0.5, 0.56], wide: [0.05, 0.12], swell: 2.3 },
  cross: { every: 23, share: 0.42, wide: 0.03, sway: 0.55, run: 1.3 },
  tar: { colour: [0.02, 0.02, 0.021], cover: 0.8, rough: 0.56, wet: 0.4 },
  verge: { from: 6.85, soft: 0.2, tone: 1.12, rough: 0.05 },
  dust: { reach: [0.9, 3.5], stray: 1.3, colour: [0.25, 0.202, 0.146], share: 0.72 },
  damp: { reach: [0.3, 3.9], dark: 0.36, deck: 0.5, patchy: 0.14, most: 0.75 },
  rough: { base: 0.88, least: 0.44 },
  shine: { rough: [0.48, 0.72], worn: [0.68, 0.88], oil: 0.4, rubber: 0.6, used: 0.2, wet: 0.8, damp: 0.62, broad: [0.22, 0.14], least: 0.3, night: 0.72 },
  dusk: { near: [0.62, 0.44], far: [1, 1.3], gain: [0.5, 0.6], grit: 0.6, streak: 0.55 },
  day: [2.0, 1.92, 1.84],
  sun: {
    grain: -0.55, quiet: -0.75, seen: [0.3, 2.2], strip: 0.1, flat: 0.82, worn: 0.35,
    marble: { size: [26, 620], least: 0.15, gain: 0.7, most: 0.12 },
    stones: { gain: 0.35, rush: 0.6, seen: [0.02, 0.11] },
    streak: { size: [7.3, 83], least: 0.05, gain: 0.6, most: 0.12, wet: { least: 0.09, gain: 0.8, most: 0.2 }, tone: 0.35 }, patch: 0.08, repaired: 0.6,
    track: { away: 0.95, wide: 0.46, sway: 0.5, run: 61, least: 0.35 },
    rut: { away: 0.9, core: 0.16, soft: 0.34, sway: 0.24, run: 73, least: 0.72, dark: 0.12, smooth: 0.08 },
    oil: { wide: 0.42, run: 37, dark: 0.13 },
    edge: { reach: [-2.4, 0.9], stray: 0.7, share: 0.04 },
    glow: { curve: 2, glare: 6, tone: [0.05, 0.08], shine: [0.3, 0.2], shade: [0.35, 0.25], rough: 0.05 },
    seam: { keep: 0.3, soft: 0.05, sway: 0.5, run: 31, wide: [0.03, 0.06], pale: 0.6, every: 47, broken: [0.34, 0.62], solid: 0.85 },
    crack: { thin: 0.7, pale: 0.8, from: [0.4, 0.5] }, marks: 0.7,
    tyre: { runs: [67, 97, 131], apart: 0.79, wide: 0.17, soft: 0.08, stray: 3.6, drift: 2.4, bow: 2.2, begin: [0, 0.16], until: [0.52, 1], share: 0.95, base: 0, often: 0.12, dark: 0.31, torn: [0.84, 0.3] },
    mend: { every: 83, share: 0.46, wide: [0.42, 0.95], half: [5, 21], place: [0.27, 0.73], tones: [0.83, 1.09], pale: 0.36, cut: 0.03, seal: 0.06, sealed: 0.3, ends: 0.08 },
    cut: 0.05,
    sheen: { curve: 4, calm: 0.85, near: [0.42, 0.5], far: [1.1, 0.9], polish: { fresh: 0.12, rubber: 0.4, oil: 0.3, patch: 0.4 }, gain: [1.6, 1.2], away: 0.45 },
  },
  film: { wide: 0.34, pool: 0.32, small: 0.18, broad: 0.12, track: 0.3, rubber: 0.05, sealed: 0.15, patch: 0.06, edge: 0.16, edgeAt: [3.9, 0.8], runsOff: [SKY.parts - 18, SKY.parts - 6, GORE.meets - 9, GORE.meets + 1], crown: 0.07, from: [-0.07, 0.2], share: 0.9, dark: 0.38, damp: 0.14 },
  night: { tone: [0.64, 0.74, 0.84], held: 0.8, stones: 0.28 },
  hue: { warm: [1.6, 2.6], cool: 0.6 },
  slow: [0.3, 1],
  fire: { size: 0.02, least: 0.012, gain: 0.06, soft: 1.1 },
  drains: { every: 41, lateral: 9.62, size: [0.3, 0.62], bars: 9, colour: [0.024, 0.022, 0.02], rim: 0.05 },
  goal: { at: COURSE_METRES, half: 6.5, across: 26, rows: 4, light: [0.5, 0.475, 0.42], dark: [0.026, 0.025, 0.025], kept: 0.95, track: 0.2, tyres: 0.5, rubber: 0.14, broad: 0.12, grit: 0.1, rough: 0.66, shine: [0.44, 0.4] },
} as const;

export const PAINT_WEAR = {
  runs: [31, 7.3, 3.1],
  worn: { long: 0.62, short: 0.38, from: 0.44, gain: 0.95, ragged: 0.1 },
  thin: { from: [0.52, 0.94], share: 0.55 },
  dirt: { run: 17, colour: [0.56, 0.52, 0.46], share: 0.62 },
  rim: { wide: 0.13, dark: 0.3 },
  night: { tone: 0.56, held: 0.6 },
  stones: { wide: 0.17, across: 13, along: 5, spread: 4.4, seen: [0.006, 0.024], rim: 0.24, ragged: 1.2, from: [0.75, 1.75], share: 0.5, pits: 0.12 },
  kept: 0.65,
} as const;

export interface RoadLine {
  readonly lateral: number;
  readonly load: number;
}

export function planRoadLine(track: Track): (station: number) => RoadLine {
  const line = planRaceLine(track), { reach, step, corner, easy, landing, blend } = ROAD_LINE, touch = STATION.rampTo + JUMP.metres;
  const bent = (station: number): number => smoothstep(corner[0], corner[1], Math.abs(sampleAt(track, Math.round(mod(station, track.length) / track.spacing)).curvature));
  return (station) => {
    let bends = 0, count = 0;
    for (let away: number = reach[0]; away <= reach[1]; away += step) {
      bends += bent(station + away);
      count++;
    }
    const at = mod(station, track.length) - touch, landed = smoothstep(landing.from, landing.full, at) * (1 - smoothstep(landing.until, landing.gone, at));
    const lateral = (line.offsetAt(station - blend) + 2 * line.offsetAt(station) + line.offsetAt(station + blend)) / 4;
    return { lateral, load: clamp(Math.max(easy + (1 - easy) * bends / count, landed), 0, 1) };
  };
}

const { sun, deckUntil, lane, strip, broad, grain, far, sway, traffic, wheel, oil, rubber, marks, patch, joint, crack, cross, tar, verge, dust, damp, rough, shine, dusk, day, film, night: dark, hue, slow, fire, drains, goal } = ROAD_WEAR;
export const GOAL_SQUARE = goal.half * 2 / goal.across;
const goalHalf = [goal.half, goal.rows * GOAL_SQUARE / 2] as const;
const laidOver = (size: readonly [number, number], least: number): string => `(textureLod(map, wearAt / ${v(size)}, log2(max(max(wearSoft.x * ${n(SOFT_GRAIN.texels / size[0])}, wearSoft.y * ${n(SOFT_GRAIN.texels / size[1])}), ${n(Number((least * SOFT_GRAIN.texels / size[0]).toFixed(2)))}))).g / ${n(grain.middle)} - 1.0)`;
const SUN_STREAKS = laidOver(sun.streak.size, sun.streak.least), WET_STREAKS = laidOver(sun.streak.size, sun.streak.wet.least), SUN_MARBLE = laidOver(sun.marble.size, sun.marble.least), RUSH = `(uGrain / ${n(SOFT_GRAIN.most)})`;
const run = (metres: number, seed: string): string => `wearSlow(vec2(wearAt.y, wearSoft.y) / ${n(metres)}, ${seed})`;

export const ROAD_WEAR_VERTEX = { declare: 'attribute vec2 aRaceLine;\nvarying vec2 vRaceLine;', body: 'vRaceLine = aRaceLine;' } as const;

const WEAR_NOISE = `float wearHash(float at){ return fract(sin(at) * 43758.5453); }
float wearRun(float at, float seed){
  float cell = floor(at), inside = fract(at);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(wearHash(cell * 12.9898 + seed), wearHash(cell * 12.9898 + 12.9898 + seed), inside);
}`;

const WEAR_LINES = `${WEAR_NOISE}
float wearSlow(vec2 along, float seed){ return mix(wearRun(along.x, seed), 0.5, smoothstep(${slow.map(n).join(', ')}, along.y)); }
float wearLine(float away, float wide, float soft){ return (1.0 - smoothstep(wide * 0.5, wide * 0.5 + soft, abs(away))) * min(1.0, wide / soft); }
float wearSkid(vec2 line, float along, float seed, float soft){
  float cell = floor(along), inside = along - cell, who = cell * 7.31 + seed;
  float away = abs(line.x - (wearHash(who) - 0.5) * ${n(marks.stray)} - (wearHash(who + 1.7) - 0.5) * ${n(marks.drift)} * inside) - ${n(marks.apart)};
  return smoothstep(0.0, ${n(marks.begin)}, line.y * ${n(marks.share)} - wearHash(who + 3.1)) * wearLine(away, ${n(marks.wide)}, soft) * smoothstep(0.0, 0.22, inside) * (1.0 - smoothstep(0.5, 1.0, inside));
}
float wearTyre(vec2 line, float along, float seed, float soft){
  float cell = floor(along), inside = along - cell, who = cell * 5.77 + seed;
  float away = abs(line.x - (wearHash(who) - 0.5) * ${n(sun.tyre.stray)} - (wearHash(who + 1.7) - 0.5) * ${n(sun.tyre.drift)} * inside - (wearHash(who + 4.3) - 0.5) * ${n(sun.tyre.bow)} * inside * inside) - ${n(sun.tyre.apart)};
  return smoothstep(0.0, ${n(sun.tyre.often)}, line.y * ${n(sun.tyre.share)} + ${n(sun.tyre.base)} - wearHash(who + 3.1)) * wearLine(away, ${n(sun.tyre.wide)}, soft) * smoothstep(${sun.tyre.begin.map(n).join(', ')}, inside) * (1.0 - smoothstep(${sun.tyre.until.map(n).join(', ')}, inside)) * (0.62 + 0.38 * wearHash(who + 6.1));
}`;

export const ROAD_WEAR_PARS = `varying vec2 vRaceLine;
const float wearFrom = 0.0;
${WEAR_LINES}`;

export const plateWearPars = (lap: number): string => `uniform float uDusk;
const vec2 vRaceLine = vec2(99.0, 0.0);
const float wearFrom = ${n(lap)}, mirageInside = 0.0;
vec2 mirageShine = vec2(1.0);
${WEAR_LINES}`;

export const PLATE_SHINE = 'reflectedLight.directSpecular *= mirageShine.x;\nradiance *= mirageShine.y;';

export const ROAD_WEAR_BODY = `vec2 wearAt = vMapUv * ${n(ROAD.tileMetres)} + vec2(0.0, wearFrom), wearSoft = max(fwidth(wearAt), vec2(0.004));
float wearFar = smoothstep(${n(far.from)}, ${n(far.gone)}, wearSoft.y);
float wearDeck = step(wearAt.y, ${n(deckUntil)}), laneWho = floor(wearAt.x / ${n(lane)} + 0.5), laneAt = wearAt.x - laneWho * ${n(lane)};
float broad = (texture2D(roughnessMap, wearAt.x * ${v(broad.across)} + wearAt.y * ${v(broad.along)} + 0.13, ${n(broad.blur)}).r - ${n(broad.middle)}) * ${n(broad.gain)};
const float stripWide = ${n(strip.wide)};
float stripAt = (wearAt.x - ${n(strip.shift)}) / stripWide, stripWho = floor(stripAt), jointWho = floor(stripAt + 0.5);
float tone = 1.0 + broad * ${n(broad.tone)} + (sampledDiffuseColor.g / ${n(grain.middle)} - 1.0) * mix(mix(${n(grain.tone[0])}, mix(${n(sun.grain)}, ${n(grain.tone[1])}, uTurn), uGrain / ${n(SOFT_GRAIN.most)}), ${n(sun.quiet)}, smoothstep(${sun.seen.map(n).join(', ')}, wearSoft.y) * (1.0 - uTurn)) + (wearHash(stripWho * 5.17 + 61.0) - 0.5) * ${n(strip.tone)} + (${run(strip.run, 'stripWho * 5.17 + 67.0')} - 0.5) * ${n(strip.drift)};
tone += (sampledDiffuseColor.g / ${n(grain.middle)} - 1.0) * ${n(sun.stones.gain)} * (1.0 - smoothstep(${sun.stones.seen.map(n).join(', ')}, wearSoft.y)) * (1.0 - ${RUSH} * ${n(sun.stones.rush)}) * (1.0 - uTurn);
float rough = ${n(rough.base)} + broad * ${n(broad.rough)};
float trackMid = (stripAt - stripWho - 0.5) * stripWide + (${run(sway.run, 'stripWho * 3.1 + 13.0')} - 0.5) * ${n(sun.track.sway)}, trackAway = (abs(trackMid) - ${n(sun.track.away)}) / ${n(sun.track.wide)};
float tracked = exp(-trackAway * trackAway) * mix(${n(sun.track.least)}, 1.0, ${run(sun.track.run, 'stripWho * 4.3 + step(0.0, trackMid) * 2.1 + 3.0')});
float patchRun = wearAt.y / ${n(patch.every)} + wearHash(stripWho * 3.7 + 3.1), patchWho = floor(patchRun) * 7.13 + stripWho * 3.7;
float patchEnd = (mix(${patch.half.map(n).join(', ')}, wearHash(patchWho + 1.3)) - abs(fract(patchRun) - 0.5)) * ${n(patch.every)} + broad * ${n(patch.ragged)} * uTurn;
float patchSoft = max(mix(${n(sun.cut)}, ${n(patch.soft)}, uTurn), wearSoft.y), patched = step(${n(1 - patch.share)}, wearHash(patchWho)) * smoothstep(-patchSoft, patchSoft, patchEnd), patchBright = step(${n(1 - patch.bright)}, wearHash(patchWho + 2.9));
tone *= mix(1.0, mix(${patch.tones.map(n).join(', ')}, patchBright), patched * mix(${n(sun.repaired)}, 1.0, uTurn));
rough -= patched * (1.0 - patchBright) * ${n(patch.smooth)};
float laneSway = laneAt + (${run(sway.run, 'laneWho * 9.1 + 5.0')} - 0.5) * ${n(sway.wide)}, wheelAway = (abs(laneSway) - ${n(wheel.away)}) / ${n(wheel.wide)};
float worn = exp(-wheelAway * wheelAway) * mix(${n(wheel.least)}, 1.0, ${run(wheel.run, 'laneWho * 4.3 + step(0.0, laneSway) * 2.1 + 11.0')});
float trafficAway = laneSway / ${n(traffic.wide)}, used = exp(-trafficAway * trafficAway), oilAway = laneSway / ${n(oil.wide)};
float oiled = exp(-oilAway * oilAway) * smoothstep(${oil.broken.map(n).join(', ')}, ${run(oil.run, 'laneWho * 6.7 + 23.0')});
float lineAway = vRaceLine.x / ${n(rubber.wide)}, rubbered = exp(-lineAway * lineAway) * vRaceLine.y;
float skids = max(wearSkid(vRaceLine, wearAt.y / ${n(marks.runs[0])}, 71.0, max(wearSoft.x, ${n(marks.soft)})), wearSkid(vRaceLine, wearAt.y / ${n(marks.runs[1])}, 83.0, max(wearSoft.x, ${n(marks.soft)}))) * mix(${n(sun.marks)}, ${n(marks.wet)}, uTurn);
skids *= clamp(${n(marks.torn[0])} + broad * ${n(marks.torn[1])}, 0.0, 1.0);
tone *= (1.0 - worn * ${n(wheel.dark)} * mix(${n(sun.worn)}, 1.0, uTurn) - used * ${n(traffic.dark)}) * (1.0 - oiled * ${n(oil.dark)}) * (1.0 - rubbered * ${n(rubber.dark)}) * (1.0 - skids * ${n(marks.dark)});
rough -= worn * ${n(wheel.smooth)} + used * ${n(traffic.smooth)} + oiled * ${n(oil.smooth)} + rubbered * ${n(rubber.smooth)};
float vergeAway = abs(wearAt.x) - ${n(verge.from)}, onVerge = smoothstep(${n(-verge.soft)}, ${n(verge.soft)}, vergeAway);
tone *= mix(1.0, ${n(verge.tone)}, onVerge);
rough += onVerge * ${n(verge.rough)};
float jointAway = (stripAt - jointWho) * stripWide + (${run(joint.run, 'jointWho * 8.3 + 51.0')} - 0.5) * ${n(joint.sway)} + (${run(sun.seam.run, 'jointWho * 8.3 + 59.0')} - 0.5) * ${n(sun.seam.sway)} * (1.0 - uTurn), jointSealed = smoothstep(${joint.from.map(n).join(', ')}, ${run(joint.runs, 'jointWho * 8.3 + 53.0')});
float seamKept = mix(step(${n(sun.seam.keep)}, wearHash(jointWho * 5.3 + 2.7)) * smoothstep(${sun.seam.broken.map(n).join(', ')}, ${run(sun.seam.every, 'jointWho * 8.3 + 5.0')}) * ${n(sun.seam.pale)}, 1.0, uTurn);
float sealed = seamKept * wearLine(jointAway, mix(mix(${sun.seam.wide.map(n).join(', ')}, jointSealed), mix(${n(joint.shut)}, ${n(joint.sealed)}, jointSealed), uTurn), wearSoft.x) * mix(${n(joint.faint)}, mix(${n(sun.seam.solid)}, 0.5 + 0.5 * ${run(joint.patchy, 'jointWho * 8.3 + 57.0')}, uTurn), jointSealed);
float crackAway = (stripAt - stripWho - 0.5) * stripWide - (wearHash(stripWho * 2.9 + 29.0) - 0.5) * ${n(crack.stray)} - (${run(crack.runs[0], 'stripWho * 7.7 + 31.0')} - 0.5) * ${n(crack.sway[0])} - (${run(crack.runs[1], 'stripWho * 7.7 + 37.0')} - 0.5) * ${n(crack.sway[1])};
sealed = max(sealed, mix(${n(sun.crack.pale)}, 1.0, uTurn) * wearLine(crackAway, mix(${crack.wide.map(n).join(', ')}, ${run(crack.swell, '47.0')}) * mix(${n(sun.crack.thin)}, 1.0, uTurn), wearSoft.x) * smoothstep(mix(${n(sun.crack.from[0])}, ${n(crack.from[0])}, uTurn), mix(${n(sun.crack.from[1])}, ${n(crack.from[1])}, uTurn), ${run(crack.on, 'stripWho * 7.7 + 43.0')}) * (1.0 - wearDeck));
float crossRun = wearAt.y / ${n(cross.every)} + wearHash(stripWho * 1.9 + 91.0), crossAway = (fract(crossRun) - 0.5) * ${n(cross.every)} + (wearRun(wearAt.x / ${n(cross.run)}, floor(crossRun) * 3.3 + 7.0) - 0.5) * ${n(cross.sway)};
sealed = max(sealed, step(${n(1 - cross.share)}, wearHash(floor(crossRun) * 3.3 + stripWho * 1.9)) * wearLine(crossAway, ${n(cross.wide)}, wearSoft.y));
tone = mix(tone, ${n(far.tone)}, wearFar);
rough = mix(rough, ${n(far.rough)}, wearFar);
sealed *= (1.0 - wearFar) * mix(1.0, ${n(tar.wet)}, uTurn);
diffuseColor.rgb = mix(diffuseColor.rgb * max(tone, 0.2), ${v(tar.colour)}, sealed * ${n(tar.cover)});
rough = mix(rough, ${n(tar.rough)}, sealed * ${n(tar.cover)});
float wearDry = (1.0 - uTurn) * (1.0 - mirageInside);
float dusty = smoothstep(${dust.reach.map(n).join(', ')}, vergeAway + broad * ${n(dust.stray)}) * wearDry * (1.0 - wearDeck);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(dust.colour)} * (1.0 + broad * 0.2), dusty * ${n(dust.share)});
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(dust.colour)}, smoothstep(${sun.edge.reach.map(n).join(', ')}, vergeAway + broad * ${n(sun.edge.stray)}) * wearDry * (1.0 - wearDeck) * (1.0 - dusty) * ${n(sun.edge.share)});
rough = mix(rough, 1.0, dusty);
roughnessFactor = clamp(roughnessFactor * rough, ${n(rough.least)}, 1.0);
normal = normalize(mix(normal, nonPerturbedNormal, clamp(worn + rubbered + sealed, 0.0, 1.0) * ${n(wheel.flat)}));
mirageShine = mix(${v(shine.rough)}, ${v(shine.worn)}, clamp(worn + oiled * ${n(shine.oil)} + rubbered * ${n(shine.rubber)} + used * ${n(shine.used)}, 0.0, 1.0)) * max(1.0 + broad * ${v(shine.broad)}, vec2(${n(shine.least)}));
mirageShine = mix(mirageShine, ${v(far.shine)}, wearFar);
float wearDay = wearDry * (1.0 - uDusk);
if (wearDry > 0.0) {
  float sunMid = laneAt + (${run(sun.rut.run, 'laneWho * 3.1 + 17.0')} - 0.5) * ${n(sun.rut.sway)};
  float sunRut = (1.0 - smoothstep(${n(sun.rut.core)}, ${n(sun.rut.core)} + max(${n(sun.rut.soft)}, wearSoft.x), abs(abs(sunMid) - ${n(sun.rut.away)}))) * mix(${n(sun.rut.least)}, 1.0, ${run(sun.track.run, 'laneWho * 4.3 + step(0.0, sunMid) * 2.1 + 3.0')});
  float sunOilAway = sunMid / ${n(sun.oil.wide)}, sunOil = exp(-sunOilAway * sunOilAway) * ${run(sun.oil.run, 'laneWho * 6.7 + 29.0')};
  float seamSoft = max(${n(sun.seam.soft)}, wearSoft.x), freshSide = mod(jointWho, 2.0), sunFresh = mix(1.0 - freshSide, freshSide, smoothstep(-seamSoft, seamSoft, jointAway));
  float sunTone = (1.0 - sunRut * ${n(sun.rut.dark)}) * (1.0 - sunOil * ${n(sun.oil.dark)}) * (1.0 + (0.5 - sunFresh) * ${n(sun.strip)}) * (1.0 - patched * (1.0 - patchBright) * ${n(sun.patch)});
  sunTone *= 1.0 + clamp(${SUN_STREAKS} * ${n(sun.streak.gain)}, ${n(-sun.streak.most)}, ${n(sun.streak.most)}) * ${RUSH} * mix(1.0, ${n(dusk.streak)}, uDusk);
  sunTone *= 1.0 + clamp(${SUN_MARBLE} * ${n(sun.marble.gain)}, ${n(-sun.marble.most)}, ${n(sun.marble.most)});
  float mendRun = wearAt.y / ${n(sun.mend.every)} + wearHash(stripWho * 2.3 + 17.0), mendWho = floor(mendRun) * 5.93 + stripWho * 3.1, mendKept = step(${n(1 - sun.mend.share)}, wearHash(mendWho)) * (1.0 - wearFar);
  vec2 mendIn = vec2(mix(${sun.mend.wide.map(n).join(', ')}, wearHash(mendWho + 0.7)), mix(${sun.mend.half.map(n).join(', ')}, wearHash(mendWho + 1.9))) - abs(vec2((stripAt - stripWho - mix(${sun.mend.place.map(n).join(', ')}, wearHash(mendWho + 3.3))) * stripWide, (fract(mendRun) - 0.5) * ${n(sun.mend.every)}));
  vec2 mendSoft = max(wearSoft, vec2(${n(sun.mend.cut)})), mendOver = smoothstep(-mendSoft, mendSoft, mendIn);
  float mended = mendOver.x * mendOver.y * mendKept, sideAway = (0.5 - abs(stripAt - stripWho - 0.5)) * stripWide;
  float mendSeal = max(wearLine(mendIn.x, ${n(sun.mend.seal)}, wearSoft.x) * mendOver.y, wearLine(mendIn.y, ${n(sun.mend.ends)}, wearSoft.y) * mendOver.x) * mendKept;
  mendSeal = max(mendSeal, max(wearLine(sideAway, ${n(sun.mend.seal)}, wearSoft.x) * patched, wearLine(patchEnd, ${n(sun.mend.ends)}, wearSoft.y) * step(${n(1 - patch.share)}, wearHash(patchWho))) * (1.0 - wearFar));
  sunTone *= mix(1.0, mix(${sun.mend.tones.map(n).join(', ')}, step(${n(1 - sun.mend.pale)}, wearHash(mendWho + 5.1))), mended);
  float tyreSoft = max(wearSoft.x, ${n(sun.tyre.soft)}), tyres = max(max(wearTyre(vRaceLine, wearAt.y / ${n(sun.tyre.runs[0])}, 17.0, tyreSoft), wearTyre(vRaceLine, wearAt.y / ${n(sun.tyre.runs[1])}, 29.0, tyreSoft)), wearTyre(vRaceLine, wearAt.y / ${n(sun.tyre.runs[2])}, 47.0, tyreSoft)) * clamp(${n(sun.tyre.torn[0])} + broad * ${n(sun.tyre.torn[1])}, 0.0, 1.0) * wearDay;
  sunTone *= 1.0 - tyres * ${n(sun.tyre.dark)};
  diffuseColor.rgb *= mix(1.0, mix(sunTone, 1.0, wearFar), wearDry) * mix(vec3(1.0), ${v(day)}, wearDay);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${v(tar.colour)}, mendSeal * ${n(sun.mend.sealed)} * wearDry * (1.0 - dusty));
  vec3 sunSight = normalize(vMirage - cameraPosition);
  float sheenFlat = pow(max(1.0 - abs(sunSight.y), 0.0), ${n(sun.sheen.curve)}), sunAhead = dot(normalize(sunSight.xz + vec2(0.0001)), normalize(uDayWay.xz + vec2(0.0001)));
  float sunTowards = 0.5 + 0.5 * sunAhead, sunFacing = pow(max(sunTowards, 0.0), ${n(sun.glow.curve)}) * sheenFlat, sunGlare = pow(max(sunTowards, 0.0), ${n(sun.glow.glare)}) * sheenFlat * sheenFlat, sunBehind = max(-sunAhead, 0.0) * sheenFlat;
  diffuseColor.rgb *= 1.0 + (sunFacing * ${n(sun.glow.tone[0])} - sunBehind * ${n(sun.glow.tone[1])}) * wearDry;
  float polish = mix(clamp(sunRut + sunFresh * ${n(sun.sheen.polish.fresh)} + rubbered * ${n(sun.sheen.polish.rubber)} - sunOil * ${n(sun.sheen.polish.oil)} - patched * ${n(sun.sheen.polish.patch)} - sealed, 0.0, 1.0), ${n(sun.sheen.away)}, wearFar) * (1.0 - dusty);
  roughnessFactor = clamp(roughnessFactor + (sunBehind * ${n(sun.glow.rough)} - polish * ${n(sun.rut.smooth)}) * wearDay, ${n(rough.least)}, 1.0);
  normal = normalize(mix(normal, nonPerturbedNormal, max(sheenFlat * ${n(sun.sheen.calm)} * wearDay, ${RUSH} * ${n(sun.flat)} * wearDry)));
  float wearGrit = clamp(sampledDiffuseColor.g / ${n(grain.middle)} - 1.0, ${grain.range.map(n).join(', ')}) * (1.0 - smoothstep(${grain.seen.map(n).join(', ')}, wearSoft.y));
  mirageShine = mix(mirageShine, mix(${v(dusk.near)}, ${v(dusk.far)}, sheenFlat) * (1.0 + (polish - ${n(sun.sheen.away)}) * ${v(dusk.gain)}) * mix(sunTone, 1.0, wearFar) * (1.0 + wearGrit * ${n(dusk.grit)}), wearDry * uDusk);
  mirageShine = mix(mirageShine, mix(${v(sun.sheen.near)}, ${v(sun.sheen.far)}, sheenFlat) * (1.0 + (polish - ${n(sun.sheen.away)}) * sunGlare * ${v(sun.sheen.gain)}) * (1.0 + sunFacing * ${v(sun.glow.shine)} - sunBehind * ${v(sun.glow.shade)}), wearDay);
  vec2 drainAt = vec2(abs(wearAt.x) - ${n(drains.lateral)}, (fract(wearAt.y / ${n(drains.every)}) - 0.5) * ${n(drains.every)}), drainIn = ${v(drains.size)} - abs(drainAt);
  vec2 drainOver = clamp(min(drainAt + wearSoft * 0.5, ${v(drains.size)}) - max(drainAt - wearSoft * 0.5, -${v(drains.size)}), vec2(0.0), wearSoft) / wearSoft;
  float drainEdge = min(drainIn.x, drainIn.y), drainOn = drainOver.x * drainOver.y * wearDay;
  float drainBar = mix(0.5, smoothstep(0.3, 0.42, abs(fract(drainAt.y / ${n(drains.size[1] * 2)} * ${n(drains.bars)}) - 0.5)), 1.0 - smoothstep(0.02, 0.12, wearSoft.y));
  vec3 drainColour = mix(${v(drains.colour)} * 0.25, vec3(0.12, 0.1, 0.085), max(drainBar, 1.0 - smoothstep(0.0, ${n(drains.rim)}, drainEdge)));
  diffuseColor.rgb = mix(diffuseColor.rgb, drainColour, drainOn);
  vec2 goalAt = vec2(wearAt.x, wearAt.y - ${n(goal.at)});
  if (abs(goalAt.y) < ${n(goalHalf[1])} + wearSoft.y * 0.5) {
    vec2 goalOver = clamp(min(goalAt + wearSoft * 0.5, ${v(goalHalf)}) - max(goalAt - wearSoft * 0.5, -${v(goalHalf)}), vec2(0.0), wearSoft) / wearSoft, goalCell = goalAt / ${n(GOAL_SQUARE)}, goalSoft = wearSoft / ${n(GOAL_SQUARE)};
    vec2 goalFlip = 2.0 * (abs(fract((goalCell - goalSoft * 0.5) * 0.5) - 0.5) - abs(fract((goalCell + goalSoft * 0.5) * 0.5) - 0.5)) / goalSoft;
    float goalKept = goalOver.x * goalOver.y * wearDry * clamp(${n(goal.kept)} - sunRut * ${n(goal.track)} - tyres * ${n(goal.tyres)} - rubbered * ${n(goal.rubber)} + broad * ${n(goal.broad)} + wearGrit * ${n(goal.grit)}, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v(goal.dark)}, ${v(goal.light)}, 0.5 - 0.5 * goalFlip.x * goalFlip.y), goalKept);
    roughnessFactor = mix(roughnessFactor, ${n(goal.rough)}, goalKept);
    mirageShine = mix(mirageShine, ${v(goal.shine)}, goalKept);
  }
  ${flatFill('wearDay')}
}`;

export const ROAD_WET_BODY = `if (uWetness > 0.0) {
  roadLamps = uTurn;
  roadBroken = clamp(${WET_STREAKS} * ${n(sun.streak.wet.gain)}, ${n(-sun.streak.wet.most)}, ${n(sun.streak.wet.most)}) * ${RUSH} * uWetness;
  diffuseColor.rgb *= 1.0 + roadBroken * ${n(sun.streak.tone)};
  diffuseColor.rgb *= 1.0 - smoothstep(${damp.reach.map(n).join(', ')}, vergeAway + broad * 0.3) * ${n(damp.dark)} * uWetness;
  diffuseColor.rgb *= 1.0 - clamp(${n(damp.deck)} + broad * ${n(damp.patchy)}, 0.0, ${n(damp.most)}) * wearDeck * uWetness;
  float edgeOpen = step(0.0, wearAt.x) * smoothstep(${n(film.runsOff[0])}, ${n(film.runsOff[1])}, vStation.x) * (1.0 - smoothstep(${n(film.runsOff[2])}, ${n(film.runsOff[3])}, vStation.x)), edgeAway = (vergeAway - ${n(film.edgeAt[0])}) / ${n(film.edgeAt[1])};
  float filmed = (resurfacing - 0.5) * ${n(film.wide)} + (drainage - 0.5) * ${n(film.pool)} + (aggregate - 0.5) * ${n(film.small)} + broad * ${n(film.broad)} + tracked * ${n(film.track)} + rubbered * ${n(film.rubber)} - sealed * ${n(film.sealed)} - patched * ${n(film.patch)} + exp(-edgeAway * edgeAway) * (1.0 - edgeOpen) * ${n(film.edge)} - ${n(film.crown)};
  float wetBand = smoothstep(${film.from.map(n).join(', ')}, mix(filmed, ${n(far.film)}, wearFar)) * ${n(film.share)} * uWetness;
  puddle = max(puddle, wetBand);
  diffuseColor.rgb *= (1.0 - wetBand * ${n(film.dark)}) * (1.0 - ${n(film.damp)} * uWetness) * max(1.0 + stones * ${n(dark.stones)} * (1.0 - wetBand), 0.2);
  diffuseColor.rgb *= mix(vec3(1.0), ${v(dark.tone)} / (1.0 + dot(vBakeNight.rgb * vBakeNight.rgb, vec3(0.2126, 0.7152, 0.0722)) * ${n(BAKE.nightRange * dark.held)}), uWetness);
  roughnessFactor = mix(roughnessFactor, wetRoughness, wetBand);
  normal = normalize(mix(normal, nonPerturbedNormal, wetBand * 0.9));
  mirageShine.y *= (1.0 - mix(${n(shine.damp)} * uWetness, 1.0, puddle) * uMirror * ${n(shine.wet)}) * mix(1.0, ${n(shine.night)}, uWetness);
}`;

export const ROAD_HUE = `if (uWetness > 0.0) {
  float hueWarm = smoothstep(outgoingLight.g * ${n(hue.warm[0])}, outgoingLight.g * ${n(hue.warm[1])} + 0.002, outgoingLight.r);
  outgoingLight.b = mix(outgoingLight.b, min(outgoingLight.b, outgoingLight.g * ${n(hue.cool)}), hueWarm * uWetness);
}`;

export const FIRE_ON_ROAD = `if (uBlaze.r > 0.0) {
  vec3 fireWay = uBlazeAt - vMirage, fireEye = normalize(cameraPosition - vMirage), fireUp = inverseTransformDirection(normal, viewMatrix);
  float fireSquare = max(dot(fireWay, fireWay), 1.0), fireRough = max(roughnessFactor * roughnessFactor, ${n(fire.least)}) + ${n(fire.size)};
  vec3 fireFrom = fireWay * inversesqrt(fireSquare), fireHalf = normalize(fireFrom + fireEye);
  float fireLow = max(dot(fireUp, fireFrom), 0.0), fireSeen = max(dot(fireUp, fireEye), 0.0);
  vec3 fireShine = uBlaze * (${n(fire.gain)} * fireLow * D_GGX(fireRough, max(dot(fireUp, fireHalf), 0.0)) * V_GGX_SmithCorrelated(fireRough, fireLow, fireSeen) * F_Schlick(0.04, 1.0, max(dot(fireEye, fireHalf), 0.0)) / (1.0 + fireSquare / ${n(BLAZE.reach ** 2)}));
  totalEmissiveRadiance += fireShine / (1.0 + max(fireShine.r, max(fireShine.g, fireShine.b)) * ${n(fire.soft)});
}`;

const { runs, worn, thin, dirt, rim, night, stones: lineStones, kept } = PAINT_WEAR;
const along = (metres: number, seed: string): string => `wearRun(vStation.x / ${n(metres)}, ${seed})`;

export const PAINT_WEAR_PARS = WEAR_NOISE;

export const PAINT_WEAR_BODY = `float paintSoft = max(fwidth(vPaintAcross), 0.03), paintSide = step(0.5, vPaintAcross) * 7.7, paintLong = ${along(runs[0], '3.0')};
float paintEaten = (max(paintLong * ${n(worn.long)} + ${along(runs[1], '5.0 + paintSide')} * ${n(worn.short)} - ${n(worn.from)}, 0.0) * ${n(worn.gain)} + ${along(runs[2], '9.0 + paintSide')} * ${n(worn.ragged)}) * (1.0 - uTurn * ${n(kept)});
float paintLeft = smoothstep(-paintSoft, paintSoft, edgeDistance - paintEaten) * (1.0 - smoothstep(${thin.from.map(n).join(', ')}, paintLong) * ${n(thin.share)} * (0.6 + 0.4 * flecks) * (1.0 - uTurn * ${n(kept)}));
float paintRim = (1.0 - smoothstep(0.0, ${n(rim.wide)}, edgeDistance - paintEaten)) * min(1.0, ${n(rim.wide)} / paintSoft);
diffuseColor.rgb *= mix(vec3(1.0), ${v(dirt.colour)}, ${along(dirt.run, '21.0')} * ${n(dirt.share)}) * (1.0 - paintRim * ${n(rim.dark)}) * mix(1.0, ${n(night.tone)} / (1.0 + dot(vBakeNight.rgb * vBakeNight.rgb, vec3(0.2126, 0.7152, 0.0722)) * ${n(BAKE.nightRange * night.held)}), uTurn);
diffuseColor.a *= paintLeft;
if (uWetness * uStreaks > 0.0) {
  vec2 paintCell = vec2(vPaintAcross * ${n(lineStones.across)}, vStation.x * ${n(lineStones.along)}), paintFine = fwidth(paintCell);
  stoneSeen = uWetness * (1.0 - smoothstep(${lineStones.seen.map(n).join(', ')}, paintSoft * ${n(lineStones.wide)}));
  stones = (mix(flecks, filteredRoadNoise(paintCell, max(paintFine.x, paintFine.y)), paintRush) - 0.5) * ${n(lineStones.spread)} * stoneSeen;
  diffuseColor.rgb *= 1.0 - clamp(-stones * ${n(lineStones.pits)}, 0.0, 0.4);
  diffuseColor.a *= 1.0 - smoothstep(${lineStones.from.map(n).join(', ')}, stones + (1.0 - smoothstep(0.0, ${n(lineStones.rim)}, edgeDistance)) * ${n(lineStones.ragged)}) * ${n(lineStones.share)} * stoneSeen;
}
roadLamps = uTurn;`;
