import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp } from '../../../sim/math.ts';
import type { BoatKind } from './anchorages.ts';
import { HULLS, type HullRow as Row } from './hull-map.ts';

type Point = readonly [number, number, number];
type Pair = readonly [number, number];

export const BOAT_PARTS = { none: 0, hull: 1, house: 2, roof: 3, cover: 4, rope: 5 } as const;
export const BOAT_CODES = { pole: 0.25, glass: 0.5, paint: 1, near: 0.05 } as const;
export const BOAT_SORTS = { always: 0, first: 1, second: 2, tender: 3 } as const;
export const LEISURE = { yacht: { always: 1.5, first: 1, second: 2, tender: 6 }, launch: { always: 3.5, first: 3, second: 4, tender: 7 }, near: 0.25, both: 0.75 } as const;

export interface BoatSkin {
  readonly tone: Point;
  readonly part?: keyof typeof BOAT_PARTS;
  readonly code?: number;
  readonly sort?: number;
  readonly thin?: number;
}

export interface BoatBuilder {
  sheet(rows: readonly (readonly Point[])[], inside: Point, skin: BoatSkin): void;
  facet(corners: readonly Point[], way: Point, skin: BoatSkin): void;
  box(from: Point, to: Point, skin: BoatSkin, top?: BoatSkin): void;
  spar(from: Point, to: Point, radii: Pair, sides: number, skin: BoatSkin): void;
  geometry(): THREE.BufferGeometry;
}

const LEAST = 1e-9;

export function boatBuilder(): BoatBuilder {
  const places: number[] = [], ways: number[] = [], shades: number[] = [], fits: number[] = [], faces: number[] = [];
  const put = (at: THREE.Vector3, way: THREE.Vector3, { tone, part = 'none', code = 0, sort = BOAT_SORTS.always, thin = 0 }: BoatSkin): number => {
    places.push(at.x, at.y, at.z);
    ways.push(way.x, way.y, way.z);
    shades.push(...tone.map((share) => Math.sqrt(share)), code);
    fits.push(BOAT_PARTS[part], 0, thin, sort);
    return places.length / 3 - 1;
  };
  const crossOf = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): THREE.Vector3 => b.clone().sub(a).cross(c.clone().sub(a));
  const lay = (corners: readonly THREE.Vector3[], turns: readonly (readonly [number, number, number])[], flat: boolean, outward: (cross: THREE.Vector3, middle: THREE.Vector3) => number, skin: BoatSkin): void => {
    const normals = corners.map(() => new THREE.Vector3()), kept: (readonly [number, number, number])[] = [];
    let side = 0;
    for (const turn of turns) {
      const [a, b, c] = turn.map((i) => corners[i] ?? new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3], cross = crossOf(a, b, c);
      if (cross.lengthSq() < LEAST) continue;
      kept.push(turn);
      side += outward(cross, a.clone().add(b).add(c).divideScalar(3));
      for (const i of turn) normals[i]?.add(cross);
    }
    const sign = side < 0 ? -1 : 1, whole = normals.reduce((sum, normal) => sum.add(normal), new THREE.Vector3()).normalize();
    const first = places.length / 3;
    corners.forEach((corner, i) => put(corner, (flat ? whole.clone() : (normals[i] ?? whole).clone().normalize()).multiplyScalar(sign), skin));
    for (const [a, b, c] of kept) faces.push(first + a, first + (sign > 0 ? b : c), first + (sign > 0 ? c : b));
  };
  const facet = (corners: readonly Point[], [x, y, z]: Point, skin: BoatSkin): void => {
    const way = new THREE.Vector3(x, y, z);
    lay(corners.map((corner) => new THREE.Vector3(...corner)), corners.slice(2).map((_, i) => [0, i + 1, i + 2] as const), true, (cross) => cross.dot(way), skin);
  };
  return {
    sheet(rows, [x, y, z], skin) {
      const wide = rows[0]?.length ?? 0, inside = new THREE.Vector3(x, y, z), turns: (readonly [number, number, number])[] = [];
      for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c + 1 < wide; c++) {
        const a = r * wide + c;
        turns.push([a, a + wide, a + 1], [a + 1, a + wide, a + wide + 1]);
      }
      lay(rows.flat().map((corner) => new THREE.Vector3(...corner)), turns, false, (cross, middle) => cross.dot(middle.sub(inside)), skin);
    },
    facet,
    box([x0, y0, z0], [x1, y1, z1], skin, top = skin) {
      facet([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], top);
      facet([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], skin);
      facet([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], skin);
      facet([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], skin);
      facet([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], skin);
    },
    spar(from, to, [start, end], sides, skin) {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), run = b.clone().sub(a).normalize(), side = new THREE.Vector3(...(Math.abs(run.x) < 0.8 ? [1, 0, 0] as const : [0, 1, 0] as const)).addScaledVector(run, Math.abs(run.x) < 0.8 ? -run.x : -run.y).normalize(), up = run.clone().cross(side), way = new THREE.Vector3(), first = places.length / 3;
      for (const [at, radius] of [[a, start], [b, end]] as const) for (let i = 0; i < sides; i++) {
        const turn = i / sides * Math.PI * 2;
        way.copy(side).multiplyScalar(Math.cos(turn)).addScaledVector(up, Math.sin(turn));
        put(at.clone().addScaledVector(way, radius), way, { ...skin, thin: skin.thin ?? Math.min(start, end) });
      }
      for (let i = 0; i < sides; i++) {
        const low = first + i, next = first + (i + 1) % sides;
        faces.push(low, next, low + sides, next, next + sides, low + sides);
      }
    },
    geometry() {
      const made = new THREE.BufferGeometry();
      made.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
      made.setAttribute('normal', new THREE.Float32BufferAttribute(ways, 3));
      made.setAttribute('_shade', new THREE.Float32BufferAttribute(shades, 4));
      made.setAttribute('_fit', new THREE.Float32BufferAttribute(fits, 4));
      return made.setIndex(faces);
    },
  };
}

export const BOAT_LOOK = {
  water: 0.04,
  bottom: { high: -0.3, keel: -0.52, wide: 0.8 },
  flare: { yacht: 0.72, launch: 1.5, dinghy: 0.8 },
  sides: [1, 0.68, 0.34, 0],
  strake: { out: 0.03, up: 0.02, down: 0.11 },
  sunk: 0.05,
  camber: 0.07,
  tone: {
    paint: [0.68, 0.68, 0.68], bottom: [0.1, 0.024, 0.017], white: [0.72, 0.705, 0.66], shade: [0.4, 0.39, 0.37], deck: [0.5, 0.47, 0.4], teak: [0.27, 0.165, 0.085], sole: [0.15, 0.095, 0.05], glass: [0.012, 0.016, 0.02],
    spar: [0.5, 0.5, 0.49], cloth: [0.74, 0.72, 0.66], canvas: [0.86, 0.86, 0.86], cream: [0.6, 0.53, 0.41], dark: [0.028, 0.03, 0.034], tube: [0.2, 0.21, 0.22], rope: [0.2, 0.17, 0.12], steel: [0.4, 0.41, 0.42], wood: [0.3, 0.2, 0.11],
  },
} as const;

const { tone } = BOAT_LOOK;

export const YACHT = {
  well: { from: -4.7, to: -1.3, wide: 0.95, seat: 0.42, sole: 0.5, bench: 0.92, coaming: [1.08, 1.26] },
  roof: [[-1.3, 1.12, 0.98, 1, 1.62], [0.2, 1.1, 0.94, 1.02, 1.6], [1.6, 0.95, 0.76, 1.08, 1.53], [2.7, 0.68, 0.46, 1.12, 1.4], [3.35, 0.42, 0.22, 1.15, 1.24]],
  windows: [[-1.08, -0.12], [0.06, 0.86], [1.02, 1.76]],
  hatches: [[0.95, 1.4, 0.24, 1.66], [2.05, 2.4, 0.19, 1.54], [3.8, 4.2, 0.22, 1.3]],
  hood: { along: [-1.62, -1.3, -0.95, -0.5], wide: [1.02, 1.02, 0.95, 0.72], high: [0.66, 0.7, 0.58, 0.05], base: 1.5, round: 0.6, steps: 6 },
  mast: { foot: [0, 1.5, 0.9], head: [0, 14.9, 0.72], radii: [0.09, 0.06] },
  boom: { at: [0, 2.5, 0.74], end: [0, 2.44, -3.5], out: [-1.5, 2.5, -3.05], radius: 0.07 },
  stays: { spread: [0.94, 7.6, 0.72], plate: [1.62, 1.1, 0.42], top: [0, 13.9, 0.74], back: [0, 1.15, -5.4], chain: [[0, 1.3, 5.9], [0, -0.4, 9]] },
  jib: { tack: [0, 1.62, 5.5], head: [0, 13.5, 0.98], radius: 0.085 },
  sail: { main: { foot: 2.72, head: 14.3, roach: 0.42, belly: 0.5 }, jib: { clew: [-1.7, 2.5, -0.5], belly: 0.62 }, up: 7, across: 5 },
  tender: -9.6,
} as const;

const rowAt = (rows: readonly Row[], z: number): Row => {
  const next = rows.findIndex(([along]) => along >= z), b = rows[next < 0 ? rows.length - 1 : next], a = rows[Math.max((next < 0 ? rows.length : next) - 1, 0)];
  if (!a || !b) throw new Error('A hull needs stations');
  const share = b[0] === a[0] ? 0 : clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
  return [z, lerp(a[1], b[1], share), lerp(a[2], b[2], share), lerp(a[3], b[3], share), lerp(a[4], b[4], share)];
};

function addHull(build: BoatBuilder, kind: Exclude<BoatKind, 'fisher'>, sort: number, strake: Point): void {
  const rows = HULLS[kind], { water, bottom, sides, strake: { out, up, down } } = BOAT_LOOK, flare = BOAT_LOOK.flare[kind], middle: Point = [0, 0.7, 0];
  const at = ([along, low, deck, sheer, rake]: Row, share: number, side: number): Point => [side * lerp(low, deck, share ** flare), lerp(water, sheer, share), along + rake * share];
  for (const side of [-1, 1]) {
    build.sheet(rows.map((row) => sides.map((share) => at(row, share, side))), middle, { tone: tone.paint, part: 'hull', code: BOAT_CODES.paint, sort });
    build.sheet(rows.map((row) => {
      const [x, y, z] = at(row, 1, side);
      return [[x + side * out * 0.4, y + up, z], [x + side * out, y - down, z]] as const;
    }), middle, { tone: strake, sort });
  }
  build.sheet(rows.map(([along, low]) => [[-low, water, along], [-low * bottom.wide, bottom.high, along], [0, bottom.keel, along], [low * bottom.wide, bottom.high, along], [low, water, along]]), middle, { tone: tone.bottom, part: 'hull', sort });
  const [stern] = rows;
  if (stern) build.facet([...sides.map((share) => at(stern, share, -1)), ...[...sides].reverse().map((share) => at(stern, share, 1))], [0, 0, -1], { tone: tone.paint, part: 'hull', code: BOAT_CODES.paint, sort });
}

function addDeck(build: BoatBuilder, kind: 'yacht' | 'launch', along: readonly number[], across: (deck: number) => readonly number[], skin: BoatSkin): void {
  build.sheet(along.map((z) => {
    const [, , deck, sheer, rake] = rowAt(HULLS[kind], z);
    return across(deck).map((x): Point => [x, sheer - BOAT_LOOK.sunk + BOAT_LOOK.camber * (1 - (x / Math.max(deck, 0.05)) ** 2), z + rake]);
  }), [0, -9, 0], skin);
}

function addTender(build: BoatBuilder, z: number, from: Point): void {
  const tube = { tone: tone.tube, sort: BOAT_SORTS.tender } as const, inside = { tone: tone.dark, sort: BOAT_SORTS.tender } as const;
  for (const side of [-1, 1]) {
    build.spar([side * 0.64, 0.24, z - 0.2], [side * 0.64, 0.26, z + 1.7], [0.2, 0.2], 7, tube);
    build.spar([side * 0.64, 0.26, z + 1.7], [0, 0.36, z + 2.6], [0.2, 0.17], 7, tube);
  }
  build.facet([[-0.6, 0.16, z], [0.6, 0.16, z], [0.6, 0.16, z + 1.7], [0, 0.2, z + 2.5], [-0.6, 0.16, z + 1.7]], [0, 1, 0], inside);
  build.box([-0.55, 0.1, z - 0.05], [0.55, 0.46, z + 0.05], inside);
  build.box([-0.14, 0.4, z - 0.34], [0.14, 0.86, z - 0.04], inside);
  build.box([-0.55, 0.34, z + 0.75], [0.55, 0.39, z + 1], { tone: tone.steel, sort: BOAT_SORTS.tender });
  build.spar([0, 0.36, z + 2.7], from, [0.016, 0.016], 3, { tone: tone.rope, part: 'rope', code: BOAT_CODES.pole, sort: BOAT_SORTS.tender });
}

type Section = readonly [z: number, base: number, top: number, low: number, high: number];

function sectionAt(sections: readonly Section[], z: number): Section {
  const next = Math.max(sections.findIndex(([along]) => along >= z), 1), a = sections[next - 1], b = sections[next];
  if (!a || !b) throw new Error('A roof needs sections');
  const share = clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
  return [z, lerp(a[1], b[1], share), lerp(a[2], b[2], share), lerp(a[3], b[3], share), lerp(a[4], b[4], share)];
}

function addSail(build: BoatBuilder, luff: readonly [Point, Point], clew: Point, roach: number, belly: number, steps: Pair): void {
  const [foot, head] = luff.map((point) => new THREE.Vector3(...point)) as [THREE.Vector3, THREE.Vector3], end = new THREE.Vector3(...clew), rows: Point[][] = [];
  for (let r = 0; r <= steps[0]; r++) {
    const up = r / steps[0], start = foot.clone().lerp(head, up), leech = end.clone().lerp(head, up), row: Point[] = [];
    leech.add(end.clone().sub(foot).normalize().multiplyScalar(roach * Math.sin(Math.PI * up)));
    for (let c = 0; c <= steps[1]; c++) {
      const out = c / steps[1], at = start.clone().lerp(leech, out);
      row.push([at.x - belly * (1 - up * 0.75) * Math.sin(Math.PI * out ** 0.7), at.y, at.z]);
    }
    rows.push(row);
  }
  for (const side of [-1, 1]) build.sheet(rows.map((row) => row.map(([x, y, z]): Point => [x + side * 0.012, y, z])), [-side * 40, 7, 0], { tone: tone.cloth, sort: BOAT_SORTS.second });
}

export function yachtShape(): THREE.BufferGeometry {
  const build = boatBuilder(), { well, roof, windows, hatches, hood, mast, boom, stays, jib, sail } = YACHT, { always, first, second } = BOAT_SORTS, teak = { tone: tone.teak }, white = { tone: tone.white }, shade = { tone: tone.shade }, glass = { tone: tone.glass, code: BOAT_CODES.glass }, pole = { tone: tone.spar, code: BOAT_CODES.pole }, rope = { tone: tone.steel, part: 'rope', code: BOAT_CODES.pole } as const;
  addHull(build, 'yacht', always, tone.wood);
  const wide = (deck: number): readonly number[] => [-deck + 0.03, -deck / 2, 0, deck / 2, deck - 0.03];
  addDeck(build, 'yacht', [-5.4, well.from], wide, teak);
  for (const side of [-1, 1]) {
    addDeck(build, 'yacht', [well.from, -4.2, -2.6, well.to], (deck) => [side * (deck - 0.03), side * well.wide], { tone: tone.deck });
    build.facet([[side * well.seat, well.bench, well.from], [side * well.wide, well.bench, well.from], [side * well.wide, well.bench, well.to], [side * well.seat, well.bench, well.to]], [0, 1, 0], teak);
    build.facet([[side * well.seat, well.sole, well.from], [side * well.seat, well.bench, well.from], [side * well.seat, well.bench, well.to], [side * well.seat, well.sole, well.to]], [-side, 0, 0], shade);
    build.box([Math.min(side * well.wide, side * well.coaming[0]), well.bench, well.from + 0.1], [Math.max(side * well.wide, side * well.coaming[0]), well.coaming[1], well.to], white);
  }
  addDeck(build, 'yacht', [well.to, -0.8, 1, 2.6, 3.9, 4.8, 5.4, 5.68], wide, { tone: tone.deck });
  build.facet([[-well.seat, well.sole, well.from], [well.seat, well.sole, well.from], [well.seat, well.sole, well.to], [-well.seat, well.sole, well.to]], [0, 1, 0], { tone: tone.sole });
  build.facet([[-well.wide, well.sole, well.from], [well.wide, well.sole, well.from], [well.wide, 1.05, well.from], [-well.wide, 1.05, well.from]], [0, 0, 1], shade);
  build.facet([[-1.12, 0.98, well.to], [1.12, 0.98, well.to], [0.98, 1.62, well.to], [-0.98, 1.62, well.to]], [0, 0, -1], shade);
  build.facet([[-0.32, well.sole, well.to - 0.01], [0.32, well.sole, well.to - 0.01], [0.3, 1.58, well.to - 0.01], [-0.3, 1.58, well.to - 0.01]], [0, 0, -1], { tone: tone.dark });
  build.box([-0.13, well.sole, -3.7], [0.13, 1.42, -3.52], { tone: tone.steel });
  for (const side of [-1, 1]) {
    build.sheet(roof.map(([z, base, top, low, high]) => [[side * base, low, z], [side * top, high, z]]), [0, 1.2, 0], white);
    for (const [from, to] of windows) build.facet(([[from + 0.05, 0.32], [to, 0.34], [to - 0.1, 0.78], [from, 0.8]] as const).map(([z, up]): Point => {
      const [, base, top, low, high] = sectionAt(roof, z);
      return [side * (lerp(base, top, up) + 0.014), lerp(low, high, up), z];
    }), [side, 0.2, 0], glass);
  }
  build.sheet(roof.map(([z, , top, , high]) => [[-top, high, z], [-top / 2, high + 0.05, z], [0, high + 0.07, z], [top / 2, high + 0.05, z], [top, high, z]]), [0, -9, 0], white);
  for (const [from, to, half, high] of hatches) build.facet([[-half, high, from], [half, high, from], [half, high - 0.04, to], [-half, high - 0.04, to]], [0, 1, 0], glass);
  const cloth = hood.along.map((z, i) => Array.from({ length: hood.steps + 1 }, (_, k): Point => {
    const turn = (k / hood.steps - 0.5) * Math.PI, half = hood.wide[i] ?? 1, high = hood.high[i] ?? 0;
    return [half * Math.sin(turn), hood.base + high * Math.max(Math.cos(turn), 0) ** hood.round, z];
  }));
  build.sheet(cloth, [0, 1.3, -1], { tone: tone.canvas, part: 'cover' });
  build.sheet(cloth, [0, 9, -1], { tone: tone.dark, part: 'cover' });
  build.spar(mast.foot, mast.head, mast.radii, 8, pole);
  build.spar(boom.at, boom.end, [boom.radius, boom.radius], 6, { ...pole, sort: first });
  build.spar(boom.at, boom.out, [boom.radius, boom.radius], 6, { ...pole, sort: second });
  build.spar([0, 2.7, 0.62], [0, 2.62, -3.3], [0.19, 0.11], 7, { tone: tone.cloth, sort: first });
  build.spar([0, 2.72, 0.68], [0, 2.63, -3.42], [0.23, 0.15], 7, { tone: tone.canvas, part: 'cover', sort: first });
  build.spar(jib.tack, jib.head, [jib.radius, jib.radius * 0.6], 6, { tone: tone.cloth, part: 'rope', code: BOAT_CODES.pole, sort: first });
  addSail(build, [[0, sail.main.foot, 0.68], [0, sail.main.head, 0.7]], boom.out, sail.main.roach, sail.main.belly, [sail.up, sail.across]);
  addSail(build, [jib.tack, jib.head], sail.jib.clew, 0, sail.jib.belly, [sail.up, sail.across]);
  const { spread, plate, top, back, chain } = stays, thin: Pair = [0.013, 0.013];
  for (const side of [-1, 1]) {
    const tip: Point = [side * spread[0], spread[1], spread[2]];
    build.spar([0, spread[1], spread[2]], tip, [0.04, 0.03], 4, pole);
    build.spar([side * plate[0], plate[1], plate[2]], tip, thin, 3, rope);
    build.spar(tip, top, thin, 3, rope);
    build.spar([side * 0.72, 1.95, 4.5], [0, 2.02, 5.95], [0.018, 0.018], 3, rope);
    build.spar([side * 1.28, 1.7, -4.3], [side * 1.05, 1.72, -5.5], [0.018, 0.018], 3, rope);
    build.spar([side * 0.72, 1.3, 4.5], [side * 0.72, 1.95, 4.5], [0.018, 0.018], 3, rope);
  }
  build.spar([-1.05, 1.72, -5.5], [1.05, 1.72, -5.5], [0.018, 0.018], 3, rope);
  build.spar(mast.head, back, thin, 3, rope);
  build.spar(chain[0], chain[1], [0.018, 0.018], 3, { ...rope, sort: first });
  addTender(build, YACHT.tender, [0.3, 1.05, -5.5]);
  return build.geometry();
}

export const LAUNCH = {
  aft: -3,
  sole: 0.98,
  gunwale: 0.2,
  walls: {
    foot: { high: 1.5, half: [[1.62, -3], [1.62, 0.4], [1.36, 1.7], [0.8, 2.55], [0, 2.85]] },
    sill: { high: 2.04, half: [[1.6, -3], [1.6, 0.3], [1.32, 1.45], [0.76, 2.2], [0, 2.45]] },
    head: { high: 2.7, half: [[1.5, -3], [1.5, -0.15], [1.2, 0.75], [0.68, 1.35], [0, 1.55]] },
    eave: { high: 2.78, half: [[1.72, -4.5], [1.72, 0], [1.36, 1], [0.76, 1.62], [0, 1.85]] },
    roof: { high: 2.92, half: [[1.62, -4.4], [1.62, -0.05], [1.28, 0.9], [0.7, 1.5], [0, 1.72]] },
  },
  posts: { wide: 0.06, out: 0.016, at: [[1, 0], [2, 0], [3, 0]] },
  fly: { floor: 2.94, high: 3.42, glass: 3.74, half: [[1.38, -3.8], [1.38, -0.5], [1, 0.35], [0, 0.62]], sofa: [[-1.2, 2.94, -3.7], [1.2, 3.34, -2.9]], helm: [[0.15, 2.94, -0.6], [0.95, 3.5, -0.15]], seat: [[0.2, 2.94, -1.5], [0.9, 3.4, -1.05]] },
  arch: { foot: [1.4, 2.9, -3.3], head: [1.12, 4.3, -3.95], radii: [0.1, 0.075], dome: [0, 4.36, -3.95], domed: [0.27, 0.24], tall: 0.26, masts: [[0.95, 6.7, -4.4], [-0.95, 5.9, -4.25]] },
  sofa: [[-1.35, 0.98, -5.9], [1.35, 1.4, -5.25]],
  platform: [[-1.65, 0.26, -6.95], [1.65, 0.4, -6.18]],
  pad: [[-0.75, 1.9, 3.2], [0.75, 2.06, 4.5]],
  hatch: [4.75, 5.15, 0.24, 2.16],
  rail: [[1.98, 2.42, 1.4], [1.66, 2.62, 3.4], [1.12, 2.8, 5.1], [0.5, 2.92, 6.3], [0, 2.96, 6.95]],
  chain: [[0, 1.9, 7.1], [0, -0.4, 10]],
  tender: -11,
} as const;

export const DINGHY = {
  wall: 0.05, floor: 0.11,
  thwarts: [[-0.72, -0.5], [0.42, 0.62]], seat: [0.3, 0.34],
  motor: [[-0.12, 0.3, -2.1], [0.12, 0.88, -1.78]],
  oars: [[0.3, 0.38, -1], [0.36, 0.42, 1.15]],
  sheet: { along: [-1.2, -0.6, 0, 0.6, 1.3], high: [0.5, 0.66, 0.62, 0.68, 0.62] },
} as const;

const around = (half: readonly Pair[], high: number): readonly Point[] => [...half.map(([x, z]): Point => [-x, high, z]), ...[...half].slice(0, -1).reverse().map(([x, z]): Point => [x, high, z])];

function addWall(build: BoatBuilder, low: readonly Point[], high: readonly Point[], inside: boolean, skin: BoatSkin): void {
  for (let i = 0; i + 1 < low.length; i++) {
    const a = low[i], b = low[i + 1], c = high[i + 1], d = high[i];
    if (!a || !b || !c || !d) continue;
    const out: Point = [b[2] - a[2], 0, a[0] - b[0]], middle = (a[0] + b[0]) * out[0] + ((a[2] + b[2]) / 2 + 1) * 2 * out[2], turn = (middle < 0 ? -1 : 1) * (inside ? -1 : 1);
    build.facet([a, b, c, d], [out[0] * turn, 0, out[2] * turn], skin);
  }
}

function addLaunch(build: BoatBuilder): void {
  const sort = BOAT_SORTS.first, { aft, sole, gunwale, walls: { foot, sill, head, eave, roof }, posts, fly, arch, sofa, platform, pad, hatch, rail, chain } = LAUNCH;
  const white = { tone: tone.white, sort }, glass = { tone: tone.glass, code: BOAT_CODES.glass, sort }, teak = { tone: tone.teak, sort }, shade = { tone: tone.shade, sort }, cream = { tone: tone.cream, sort }, pole = { tone: tone.spar, code: BOAT_CODES.pole, sort }, rope = { tone: tone.steel, part: 'rope', code: BOAT_CODES.pole, sort } as const;
  const rows = HULLS.launch, [stern] = rows, edge = (z: number): Row => rowAt(rows, z);
  addHull(build, 'launch', sort, tone.dark);
  addDeck(build, 'launch', [aft, -1.5, 1, 3, 4.5, 5.6, 6.2], (deck) => [-deck + 0.04, -deck / 2, 0, deck / 2, deck - 0.04], { tone: tone.deck, sort });
  if (stern) for (const side of [-1, 1]) {
    const along = [stern[0], -4, aft];
    build.sheet(along.map((z) => [[side * edge(z)[2], edge(z)[3], z], [side * (edge(z)[2] - gunwale), edge(z)[3], z]]), [0, -9, 0], teak);
    build.sheet(along.map((z) => [[side * (edge(z)[2] - gunwale), edge(z)[3], z], [side * (edge(z)[2] - gunwale), sole, z]]), [side * 9, 1, -4.5], shade);
  }
  build.facet([[-1.78, sole, -6.2], [1.78, sole, -6.2], [1.92, sole, aft], [-1.92, sole, aft]], [0, 1, 0], teak);
  build.box(...sofa, cream);
  build.box(...platform, white, teak);
  build.box(...pad, cream);
  build.facet([[-hatch[2], hatch[3], hatch[0]], [hatch[2], hatch[3], hatch[0]], [hatch[2], hatch[3] + 0.03, hatch[1]], [-hatch[2], hatch[3] + 0.03, hatch[1]]], [0, 1, 0], glass);
  const [a, b, c, d, e] = [foot, sill, head, eave, roof].map(({ half, high }) => around(half, high)) as [readonly Point[], readonly Point[], readonly Point[], readonly Point[], readonly Point[]];
  addWall(build, a, b, false, white);
  addWall(build, b, c, false, glass);
  addWall(build, d, e, false, white);
  build.facet(d, [0, -1, 0], shade);
  build.facet(e, [0, 1, 0], white);
  build.facet([[-1.6, sole, aft], [1.6, sole, aft], [1.5, head.high, aft], [-1.5, head.high, aft]], [0, 0, -1], glass);
  for (const [corner] of posts.at) for (const side of [-1, 1]) {
    const low = sill.half[corner], high = head.half[corner];
    if (low && high) build.facet([[side * (low[0] + posts.out), sill.high, low[1] - posts.wide], [side * (low[0] + posts.out), sill.high, low[1] + posts.wide], [side * (high[0] + posts.out), head.high, high[1] + posts.wide], [side * (high[0] + posts.out), head.high, high[1] - posts.wide]], [side, 0.2, 0.4], white);
  }
  const low = around(fly.half, fly.floor - 0.03), high = around(fly.half, fly.high), pane = around(fly.half, fly.glass).map(([x, y, z]): Point => [x * 0.94, y, z - 0.16]);
  addWall(build, low, high, false, white);
  addWall(build, low, high, true, shade);
  addWall(build, high.slice(1, -1), pane.slice(1, -1), false, glass);
  addWall(build, high.slice(1, -1), pane.slice(1, -1), true, glass);
  build.facet(around(fly.half, fly.floor), [0, 1, 0], teak);
  build.box(...fly.sofa, cream);
  build.box(...fly.helm, white);
  build.box(...fly.seat, cream);
  for (const side of [-1, 1]) {
    build.spar([side * arch.foot[0], arch.foot[1], arch.foot[2]], [side * arch.head[0], arch.head[1], arch.head[2]], arch.radii, 6, white);
    build.spar([side * 1.5, sole, -4.25], [side * 1.55, eave.high, -4.25], [0.045, 0.045], 5, pole);
    for (let i = 0; i + 1 < rail.length; i++) {
      const from = rail[i], to = rail[i + 1];
      if (!from || !to) continue;
      build.spar([side * from[0], from[1], from[2]], [side * to[0], to[1], to[2]], [0.02, 0.02], 3, rope);
      build.spar([side * from[0] * 0.97, from[1] - 0.6, from[2]], [side * from[0], from[1], from[2]], [0.018, 0.018], 3, rope);
    }
  }
  build.spar([-arch.head[0], arch.head[1], arch.head[2]], [arch.head[0], arch.head[1], arch.head[2]], [arch.radii[1], arch.radii[1]], 6, white);
  build.spar(arch.dome, [arch.dome[0], arch.dome[1] + arch.tall, arch.dome[2]], arch.domed, 10, white);
  build.facet(Array.from({ length: 10 }, (_, i): Point => [arch.domed[1] * Math.cos(i * Math.PI / 5), arch.dome[1] + arch.tall, arch.dome[2] + arch.domed[1] * Math.sin(i * Math.PI / 5)]), [0, 1, 0], white);
  for (const [x, y, z] of arch.masts) build.spar([x, arch.head[1], arch.head[2]], [x, y, z], [0.022, 0.014], 4, pole);
  build.spar(chain[0], chain[1], [0.02, 0.02], 3, rope);
  addTender(build, LAUNCH.tender, [0, 0.9, -6.3]);
}

function addDinghy(build: BoatBuilder): void {
  const sort = BOAT_SORTS.second, { wall, floor, thwarts, seat, motor, oars, sheet } = DINGHY, rows = HULLS.dinghy, wood = { tone: tone.wood, sort };
  addHull(build, 'dinghy', sort, tone.wood);
  build.sheet(rows.map(([z, water, deck, sheer, rake]) => {
    const rim = Math.max(deck - wall, 0.01), low = Math.max(water * 0.8, 0.01);
    return [[-rim, sheer, z + rake], [-low, floor + 0.1, z], [0, floor, z], [low, floor + 0.1, z], [rim, sheer, z + rake]];
  }), [0, -9, 0], wood);
  for (const [from, to] of thwarts) build.box([-0.6, seat[0], from], [0.6, seat[1], to], wood);
  build.box(...motor, { tone: tone.dark, sort });
  for (const side of [-1, 1]) build.spar([side * oars[0][0], oars[0][1], oars[0][2]], [side * oars[1][0], oars[1][1], oars[1][2]], [0.022, 0.03], 4, { tone: tone.cream, sort });
  build.sheet(sheet.along.map((z, i) => {
    const [, , deck, sheer] = rowAt(rows, z), high = sheet.high[i] ?? 0.6;
    return [[-deck - 0.02, sheer - 0.08, z], [-deck * 0.6, lerp(sheer, high, 0.8), z], [0, high, z], [deck * 0.6, lerp(sheer, high, 0.8), z], [deck + 0.02, sheer - 0.08, z]];
  }), [0, -9, 0], { tone: tone.canvas, part: 'cover', sort });
}

export function launchShape(): THREE.BufferGeometry {
  const build = boatBuilder();
  addLaunch(build);
  addDinghy(build);
  return build.geometry();
}

export function leisureShape(): THREE.BufferGeometry {
  const shapes = [[yachtShape(), LEISURE.yacht], [launchShape(), LEISURE.launch]] as const;
  for (const [shape, { always, first, second, tender }] of shapes) {
    const fit = shape.getAttribute('_fit'), sorts = [always, first, second, tender];
    for (let i = 0; i < fit.count; i++) fit.setW(i, sorts[fit.getW(i)] ?? always);
  }
  return mergeGeometries(shapes.map(([shape]) => shape));
}
