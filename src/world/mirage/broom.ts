import * as THREE from 'three';
import { surfaceMaps, type SurfaceMaps } from '../surfaces.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export const BROOM = {
  scan: 1.8,
  turn: Math.PI / 2,
  mean: [0.2373, 0.2093, 0.1842],
  least: 0.3,
  coarse: { scale: 0.23, shift: [0.31, 0.77] },
  thin: { metres: [7.9, 240], shift: [0.13, 0.41] },
  band: { metres: [17, 900], shift: [0.57, 0.23], blur: 4 },
  tone: { near: [-0.65, 0.65], coarse: [0.25, 0.08], thin: [0.04, 0.012], band: [0.6, 0.09] },
  slab: { tone: 0.09, who: [17.3, 3.7], fades: [0.2, 0.7] },
  lane: { away: 0.92, wide: 0.36, sway: 0.5, runs: [61, 43], least: 0.55, dark: 0.24 },
  drip: { wide: 0.44, run: 37, least: 0.3, dark: 0.12 },
  skid: { apart: 0.79, reach: 0.1, soft: 0.07, stray: 3.4, drift: 2.6, bow: 4.5, share: 0.72, begins: 0.16, ends: [0.45, 1], faint: 0.55 },
  crack: { share: 0.16, reach: 0.005, place: [0.25, 0.75], broad: [0.9, 0.9], small: [4.1, 0.16], dark: 0.5 },
} as const;

const { mean, least, coarse, thin, band, tone, slab, lane, drip, skid, crack } = BROOM;

export function broomMaps(scan: number = BROOM.scan): SurfaceMaps {
  const maps = surfaceMaps('sidewalk', 1 / scan);
  for (const picture of [maps.map, maps.normalMap, maps.roughnessMap]) picture.rotation = BROOM.turn;
  return maps;
}

export const broomColour = ([red, green, blue]: readonly [number, number, number]): THREE.Color => new THREE.Color().setRGB(red / mean[0], green / mean[1], blue / mean[2]);

export const BROOM_PARS = `float broomHash(float at){ return fract(sin(at * 12.9898) * 43758.5453); }
float broomRun(float at, float seed){
  float cell = floor(at), inside = fract(at);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(broomHash(cell + seed), broomHash(cell + 1.0 + seed), inside);
}
float broomEven(float at, float seed, float soft){ return mix(broomRun(at, seed), 0.5, smoothstep(0.3, 1.0, soft)); }
float broomStain(float away, float reach, float soft){ return exp(-away / (reach + soft)) * reach / (reach + soft); }
float broomOff(float at, float every){ return (fract(at / every + 0.5) - 0.5) * every; }
float broomLine(float away, float reach, float soft){ return clamp((min(away + soft * 0.5, reach) - max(away - soft * 0.5, -reach)) / soft, 0.0, 1.0); }
float broomTrack(float away, float along, float seed, float soft){
  float swayed = away + (broomRun(along / ${n(lane.runs[0])}, seed) - 0.5) * ${n(lane.sway)}, off = (abs(swayed) - ${n(lane.away)}) / (${n(lane.wide)} + soft);
  return exp(-off * off) * mix(${n(lane.least)}, 1.0, broomRun(along / ${n(lane.runs[1])}, seed + step(0.0, swayed) * 2.1 + 3.0));
}
float broomSkid(vec2 at, float metres, float seed, float soft){
  float run = at.y / metres, cell = floor(run), inside = run - cell, who = cell * 7.31 + seed;
  float away = abs(at.x - (broomHash(who) - 0.5) * ${n(skid.stray)} - (broomHash(who + 1.7) - 0.5) * ${n(skid.drift)} * inside - (broomHash(who + 4.3) - 0.5) * ${n(skid.bow)} * inside * inside) - ${n(skid.apart)};
  return step(${n(Number((1 - skid.share).toFixed(4)))}, broomHash(who + 3.1)) * broomLine(away, ${n(skid.reach)}, max(soft, ${n(skid.soft)})) * smoothstep(0.0, ${n(skid.begins)}, inside) * (1.0 - smoothstep(${skid.ends.map(n).join(', ')}, inside)) * mix(${n(skid.faint)}, 1.0, broomHash(who + 6.1));
}
float broomCrack(vec2 inside, float metres, float who, float soft){
  float path = mix(${crack.place.map(n).join(', ')}, broomHash(who + 8.7)) * metres + (broomRun(inside.x * ${n(crack.broad[0])}, who) - 0.5) * ${n(crack.broad[1])} + (broomRun(inside.x * ${n(crack.small[0])}, who + 5.3) - 0.5) * ${n(crack.small[1])};
  return step(${n(Number((1 - crack.share).toFixed(4)))}, broomHash(who + 2.9)) * broomLine(inside.y - path, ${n(crack.reach)}, soft);
}`;

const share = (name: string, [gain, most]: readonly [number, number]): string => `(1.0 + clamp(${name} * ${n(gain)}, ${n(-most)}, ${n(most)}))`;

export interface BroomSite {
  readonly at: string;
  readonly soft: string;
  readonly inside: string;
  readonly slab: readonly [across: number, along: number];
  readonly lanes: readonly number[];
  readonly light?: boolean;
  readonly mottled?: boolean;
}

export function broomBody({ at, soft, inside, slab: size, lanes, light = false, mottled = true }: BroomSite): string {
  const tracks = lanes.map((lateral, k) => `broomTrack(${at}.x - ${n(lateral)}, ${at}.y, ${n(k * 9.1 + 5)}, ${soft}.x)`), drips = lanes.map((lateral, k) => `exp(-pow(max(abs(${at}.x - ${n(lateral)}) / ${n(drip.wide)}, 0.0), 2.0)) * mix(${n(drip.least)}, 1.0, broomRun(${at}.y / ${n(drip.run)}, ${n(k * 6.7 + 29)}))`);
  const most = (parts: readonly string[]): string => parts.reduce((all, part) => `max(${all}, ${part})`);
  return `vec2 broomCell = floor(${inside} / ${v(size)});
float broomWho = dot(broomCell, ${v(slab.who)}), broomNear = sampledDiffuseColor.g / ${n(mean[1])} - 1.0;
float broomCoarse = ${mottled ? `texture2D(map, vMapUv * ${n(coarse.scale)} + ${v(coarse.shift)}).g / ${n(mean[1])} - 1.0` : '0.0'};
float broomThin = texture2D(map, ${at} / ${v(thin.metres)} + ${v(thin.shift)}).g / ${n(mean[1])} - 1.0;
float broomBand = ${light ? '0.0' : `texture2D(map, ${at} / ${v(band.metres)} + ${v(band.shift)}, ${n(band.blur)}).g / ${n(mean[1])} - 1.0`};
float broomLane = ${most(tracks)}, broomDrip = ${light ? '0.0' : most(drips)};
float broomSplit = ${light ? '0.0' : `broomCrack(${inside} - broomCell * ${v(size)}, ${n(size[1])}, broomWho, ${soft}.y)`};
float broomTone = max(${share('broomNear', tone.near)} * ${share('broomCoarse', tone.coarse)} * ${share('broomThin', tone.thin)} * ${share('broomBand', tone.band)} * (1.0 + (broomHash(broomWho) - 0.5) * ${n(slab.tone * 2)} * (1.0 - smoothstep(${slab.fades.map(n).join(', ')}, ${soft}.y / ${n(size[1])}))) * (1.0 - broomLane * ${n(lane.dark)}) * (1.0 - broomDrip * ${n(drip.dark)}) * (1.0 - broomSplit * ${n(crack.dark)}), ${n(least)});`;
}
