import type * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import type { Track } from '../../../sim/track.ts';
import { mergeAll, tinted } from './deck-build.ts';
import type { Triple } from './solid.ts';
import { SKIN } from './steel-skin.ts';
import { Steelwork } from './steelwork.ts';
import { acrossOn, alongOn, DECK, floorAt, railOn, spotOn, waysOf } from './way-deck.ts';

export const DRAW_TRUSS = {
  bays: 12,
  short: 0.35,
  out: DECK.ledge + 0.22,
  low: 0.12,
  laps: 0.03,
  heel: 5.8,
  tip: 1.5,
  fall: 1.2,
  chord: { lower: [0.5, 0.46], upper: [0.48, 0.46] },
  post: [0.34, 0.3],
  heelPost: [0.62, 0.5],
  brace: [0.32, 0.28],
  gusset: { thick: 0.035, out: 0.245, low: { wide: [1.9, 0.7], tall: 1.15 }, high: { wide: [1.7, 0.6], tall: 1 } },
  drum: { radius: 1.05, thick: 0.62, sides: 20, hub: [0.5, 0.98] },
  rack: { radius: 3.25, deep: 0.36, thick: 0.34, from: 0.24, to: 1.42, steps: 9, tooth: [0.15, 0.16], teeth: 15, spokes: [0.34, 0.83, 1.32], spoke: { wide: 0.36, thin: 0.7, from: 0.95 } },
  pinion: { angle: 1.31, away: 3.84, radius: 0.35, thick: 0.4, sides: 12, shaft: 0.17 },
  pearl: { every: 1, lift: 0.16, size: 0.13, colour: [0.6, 0.54, 0.44], metres: 0.6, beam: 1.7 },
  tone: { steel: [0.29, 0.335, 0.41], rack: [0.1, 0.105, 0.115], cover: [0.34, 0.21, 0.05] },
  wash: { deck: 1.45, high: 0.7, metres: 2.8, away: 0.66, lamps: [1, 0.85] },
  lean: { flat: 0.3, from: 1, metres: 3, most: 0.45 },
} as const;

export type Side = 1 | -1;

export const SIDES = [1, -1] as const;

const { plate, laced, cover } = SKIN;

export interface Panel {
  readonly along: number;
  readonly high: number;
}

export function trussPanels(base: number): Panel[] {
  const { bays, short, heel, tip, fall } = DRAW_TRUSS, end = SKY.leaps - short;
  return Array.from({ length: bays + 1 }, (_, k): Panel => ({ along: lerp(base, end, k / bays), high: k < bays ? tip + (heel - tip) * (1 - k / (bays - 1)) ** fall : DRAW_TRUSS.low }));
}

export type Shade = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number;

export function washed(geometry: THREE.BufferGeometry | null, shade: Shade): THREE.BufferGeometry | null {
  if (!geometry) return null;
  const place = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), tone = geometry.getAttribute('color');
  for (let i = 0; i < place.count; i++) {
    const share = shade(place.getX(i), place.getY(i), place.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i));
    tone.setXYZ(i, tone.getX(i) * share, tone.getY(i) * share, tone.getZ(i) * share);
  }
  return geometry;
}

function leaned(geometry: THREE.BufferGeometry | null, highOf: (x: number, y: number, z: number) => number): THREE.BufferGeometry | null {
  if (!geometry) return null;
  const { flat, from, metres, most } = DRAW_TRUSS.lean, place = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  for (let i = 0; i < place.count; i++) {
    if (Math.abs(normal.getY(i)) > flat) continue;
    const level = normal.getY(i) - most * clamp((highOf(place.getX(i), place.getY(i), place.getZ(i)) - from) / metres, 0, 1), long = Math.hypot(normal.getX(i), level, normal.getZ(i));
    normal.setXYZ(i, normal.getX(i) / long, level / long, normal.getZ(i) / long);
  }
  return geometry;
}

export const turnedTo = ([x, y, z]: Triple, along: Triple, angle: number, radius: number): Triple => [x + along[0] * Math.cos(angle) * radius, y + Math.sin(angle) * radius, z + along[2] * Math.cos(angle) * radius];

export const ring = (centre: Triple, along: Triple, radius: number, sides: number): Triple[] => Array.from({ length: sides }, (_, k) => turnedTo(centre, along, k / sides * Math.PI * 2, radius));

export interface TrussBay {
  readonly along: number;
  readonly geometry: THREE.BufferGeometry | null;
  readonly pearls: readonly Triple[];
}

export function buildTruss(main: Track, base: number): TrussBay[] {
  const { track: sky } = waysOf(main).sky, { out, low, laps, chord, post, heelPost, brace, gusset, drum, rack, pearl, tone, wash } = DRAW_TRUSS, panels = trussPanels(base);
  const spot = (side: Side, along: number, y: number, more = 0): Triple => spotOn(sky, along, side * (railOn(main, along, side) + out + more), y);
  return panels.slice(1).map((next, k) => {
    const from = panels[k] ?? next, middle = (from.along + next.along) / 2, last = k === panels.length - 2, down = last || k % 2 === 0;
    const start = floorAt(sky, from.along, 0), rise = floorAt(sky, next.along, 0) - start, [ax, , az] = spotOn(sky, from.along, 0), [tx, , tz] = alongOn(sky, middle), [nx, , nz] = acrossOn(sky, middle), long = next.along - from.along;
    const share = clamp((middle - base) / (SKY.leaps - base), 0, 1), glow = lerp(wash.lamps[0], wash.lamps[1], share);
    const highOf = (x: number, y: number, z: number): number => Math.max(0, y - start - rise * clamp(((x - ax) * tx + (z - az) * tz) / long, 0, 1));
    const lit: Shade = (x, y, z, lx, _ly, lz) => {
      const high = highOf(x, y, z), side = Math.sign((x - ax) * nx + (z - az) * nz), faces = -(lx * nx + lz * nz) * side;
      return glow * lerp(wash.high, wash.deck, Math.exp(-high / wash.metres)) * lerp(1, wash.away, clamp(-faces, 0, 1));
    };
    const steel = new Steelwork(), dark = new Steelwork(), bright = new Steelwork(), pearls: Triple[] = [];
    for (const side of SIDES) {
      const at = (panel: Panel, y: number, more = 0): Triple => spot(side, panel.along, y, more), across = acrossOn(sky, middle);
      const beam = (a: Triple, b: Triple, [wide, deep]: readonly [number, number], skins: readonly [number, number, number], caps = false): void => steel.member(a, b, { wide, deep, up: across, caps, skins });
      beam(at(from, low), at(next, low), chord.lower, [plate, cover, cover], k === 0 || last);
      if (!last) beam(at(from, from.high), at(next, next.high), chord.upper, [plate, cover, cover], k === 0);
      beam(at(from, low), at(from, from.high), k === 0 ? heelPost : post, [plate, laced, laced]);
      beam(at(from, down ? from.high : low), at(next, down ? low : next.high), last ? chord.upper : brace, last ? [plate, cover, cover] : [plate, laced, laced], last);
      for (const more of [-gusset.out, gusset.out]) {
        const sheet = (y: number, tall: number, wide: readonly [number, number]): void => steel.member(at(from, y, more), at(from, y + tall, more), { wide, deep: gusset.thick, up: across, skins: [plate, cover, cover] });
        if (k > 0) sheet(low - chord.lower[0] / 2, gusset.low.tall, gusset.low.wide);
        sheet(from.high + chord.upper[0] / 2, -gusset.high.tall, gusset.high.wide);
      }
      if (!last) for (let i = 0; i < pearl.every; i++) {
        const on = i / pearl.every, foot = lerp(from.high, next.high, on) + chord.upper[0] / 2, bulb = (y: number): Triple => spot(side, lerp(from.along, next.along, on), y);
        dark.member(bulb(foot - laps), bulb(foot + pearl.lift - pearl.size / 2), { wide: pearl.size, deep: pearl.size, up: across });
        pearls.push(bulb(foot + pearl.lift));
      }
      if (k > 0) continue;
      const hinge = at(from, 0), along = alongOn(sky, base), thick = (metres: number): Triple => [across[0] * metres, 0, across[2] * metres], [hub, reach] = drum.hub;
      const round = (angle: number, radius: number): Triple => turnedTo(hinge, along, angle, radius);
      steel.plate(ring(hinge, along, drum.radius, drum.sides), thick(drum.thick));
      bright.plate(ring(hinge, along, hub, drum.sides), thick(reach));
      for (let step = 0; step < rack.steps; step++) {
        const turn = (part: number): number => lerp(rack.from, rack.to, part / rack.steps);
        steel.member(round(turn(step), rack.radius), round(turn(step + 1), rack.radius), { wide: rack.deep, deep: rack.thick, up: across, caps: step === 0 || step === rack.steps - 1, skins: [plate, cover, cover] });
      }
      for (let tooth = 0; tooth < rack.teeth; tooth++) {
        const turn = lerp(rack.from, rack.to, (tooth + 0.5) / rack.teeth), foot = rack.radius + rack.deep / 2;
        dark.member(round(turn, foot - laps), round(turn, foot + rack.tooth[1]), { wide: rack.tooth[0], deep: rack.thick, up: across });
      }
      for (const turn of rack.spokes) steel.member(round(turn, rack.spoke.from), round(turn, rack.radius), { wide: rack.spoke.wide, deep: rack.thick * rack.spoke.thin, up: across, caps: false, skins: [plate, cover, cover] });
    }
    return { along: from.along, pearls, geometry: leaned(mergeAll([washed(tinted(steel, tone.steel), lit), washed(tinted(dark, tone.rack), lit), washed(tinted(bright, tone.cover), lit)]), highOf) };
  });
}
