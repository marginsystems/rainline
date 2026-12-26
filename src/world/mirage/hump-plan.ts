import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { HUMP, HUMP_WAVE, humpFull } from '../../../sim/mirage/hump.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { borrowsLight } from './baked.ts';
import { DRAW_ORDER } from './draw-order.ts';
import { GROUND, layStripe, ROAD_SPREAD } from './ground.ts';
import { buildLifting, type LiftCorners, type Lifting } from './lifting.ts';
import { edgeCorners, paintOf, roadOf, roadPatch, ROAD_PATCH, type PatchCorner } from './road-patch.ts';
import type { Triple } from './solid.ts';
import { SKIN } from './steel-skin.ts';
import { Steelwork } from './steelwork.ts';

export const HUMP_DECK = {
  metres: 4.4,
  rows: 3,
  gap: 0.012,
  probe: 0.5,
  crust: { half: 12.74, from: 0.03, to: 0.36, tone: [0.4, 0.36, 0.32] },
  slab: { half: 12.7, inset: 0.05, to: 1.3, tone: [0.98, 0.87, 0.7] },
  pillar: { half: 12.5, inset: 0.26, to: 15.6, metres: 2.7, tone: [0.62, 0.45, 0.31], foot: [0.44, 0.31, 0.21], darkens: [1.3, 5] },
  wall: { lateral: 12.55, thick: 0.36, tall: 0.8, foot: 0.2, coping: [0.44, 0.14], tone: [1.42, 1.37, 1.24] },
  rail: { lateral: 12.55, posts: [0.25, 0.75], post: [0.07, 0.09], high: 1.24, beam: [0.1, 0.1] },
  hidden: 1.5,
  seal: { half: 12.34, wide: 0.05, lift: 0.004, thick: 0.02, tone: [0.13, 0.12, 0.11] },
  guides: { laterals: [-9.4, -4.2, 4.2, 9.4], wide: 0.42, thick: 0.16, tone: [0.55, 0.52, 0.48] },
  shoulder: 1,
} as const;

export interface HumpBlock {
  readonly from: number;
  readonly to: number;
  readonly middle: number;
}

export interface HumpPart {
  readonly mesh: THREE.Mesh;
  readonly lifting: Lifting;
}

export interface HumpSkins {
  readonly cast: THREE.Material;
  readonly steel: THREE.Material;
}

const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, UP: Triple = [0, 1, 0], HERE = new THREE.Matrix4();

export function humpBlocks(): readonly HumpBlock[] {
  const count = Math.round((HUMP.to - HUMP.from) / HUMP_DECK.metres);
  return Array.from({ length: count }, (_, i) => {
    const from = lerp(HUMP.from, HUMP.to, i / count), to = lerp(HUMP.from, HUMP.to, (i + 1) / count);
    return { from, to, middle: (from + to) / 2 };
  });
}

const floorAt = ({ relief }: Track, station: number): number => relief?.height(station, 0, 0) ?? 0;
const { probe } = HUMP_DECK;
const slopeOf = (height: (station: number) => number, station: number): number => (height(station + probe) - height(station - probe)) / (probe * 2);

function alongAt(track: Track, station: number): { readonly tx: number; readonly tz: number; readonly fall: number; readonly climb: number } {
  const { tx, tz } = frameAlong(track, station, frame);
  return { tx, tz, fall: slopeOf((at) => floorAt(track, at), station), climb: slopeOf(humpFull, station) };
}

const rowsOf = ({ from, to }: HumpBlock): number[] => Array.from({ length: HUMP_DECK.rows }, (_, row) => lerp(from + HUMP_DECK.gap, to - HUMP_DECK.gap, row / (HUMP_DECK.rows - 1)));

const MOST = HUMP_WAVE.surge.height;

function roadTop(track: Track, blocks: readonly HumpBlock[]): HumpPart | null {
  const road = roadOf(track);
  if (!road) return null;
  const { rows } = HUMP_DECK, wide = ROAD_SPREAD.length, edge = edgeCorners(track, road, HUMP.from - ROAD_PATCH.reach, HUMP.to + ROAD_PATCH.reach);
  const stations = blocks.flatMap(rowsOf), corners = stations.map((station): PatchCorner[] => {
    const { x, z, nx, nz } = frameAlong(track, station, frame), y = floorAt(track, station);
    return ROAD_SPREAD.map((lateral, k) => ({ station, lateral, at: [x + nx * lateral, y, z + nz * lateral], light: 1, beside: k - wide + 1 }));
  });
  const mesh = roadPatch(track, road, corners, edge), index = mesh.geometry.getIndex(), perRow = (wide - 1) * 6;
  if (!index) return null;
  mesh.geometry.setIndex(Array.from(index.array).filter((_, i) => Math.floor(i / perRow) % rows !== rows - 1));
  mesh.name = 'hump-road';
  const spots = stations.flatMap((station) => ROAD_SPREAD.map(() => station)), arm = spots.map((station, k) => station - (blocks[Math.floor(k / (rows * wide))]?.middle ?? station));
  return { mesh, lifting: buildLifting(mesh.geometry, blocks.map(() => rows * wide), { full: spots.map(humpFull), arm, side: spots.map((_, k) => ROAD_SPREAD[k % wide] ?? 0), along: spots.map((station) => alongAt(track, station)) }, MOST) };
}

export function dashesIn({ from, to }: HumpBlock, first: number): { readonly start: number; readonly end: number; readonly cut: readonly [boolean, boolean] }[] {
  const [painted, every] = GROUND.dash, found = [];
  for (let start = first + Math.floor((from - painted - first) / every) * every; start < to; start += every) {
    const low = Math.max(start, from), high = Math.min(start + painted, to);
    if (high - low > HUMP_DECK.gap) found.push({ start: low, end: high, cut: [low > start, high < start + painted] as const });
  }
  return found;
}

function paintTop(track: Track, blocks: readonly HumpBlock[], firstDash: number): HumpPart | null {
  const paint = paintOf(track);
  if (!paint) return null;
  const { gap } = HUMP_DECK, step = HUMP_DECK.metres / (HUMP_DECK.rows - 1), stays = (): readonly [number, number] => [0, 0];
  const stripes = blocks.map((block) => [-1, 1].flatMap((side) => [
    layStripe(track, { start: block.from + gap, end: block.to - gap, lateral: side * GROUND.lineLateral, step, back: 0, dash: false }, stays),
    ...dashesIn({ ...block, from: block.from + gap, to: block.to - gap }, firstDash).map(({ start, end, cut }) => layStripe(track, { start, end, lateral: side * GROUND.laneLateral, step, back: 0, dash: true, cut }, stays)),
  ]));
  const made = mergeGeometries(stripes.flat()), station = made.getAttribute('aStation'), bolder = made.getAttribute('aBolder'), spots = Array.from({ length: station.count }, (_, k) => station.getX(k));
  spots.forEach((at, k) => bolder.setY(k, bolder.getY(k) + slopeOf(humpFull, at)));
  const there = paint.geometry.getAttribute('position'), marks = paint.geometry.getAttribute('aStation'), here = made.getAttribute('position'), near: number[] = [];
  for (let i = 0; i < marks.count; i++) if (marks.getX(i) > HUMP.from - ROAD_PATCH.reach && marks.getX(i) < HUMP.to + ROAD_PATCH.reach) near.push(i);
  const from = spots.map((_, k) => {
    let best = 0, away = Infinity;
    for (const i of near) {
      const far = (there.getX(i) - here.getX(k)) ** 2 + (there.getZ(i) - here.getZ(k)) ** 2;
      if (far < away) [best, away] = [i, far];
    }
    return best;
  });
  const mesh = borrowsLight(new THREE.Mesh(made, paint.material), { of: paint, from, share: spots.map(() => 1) });
  mesh.name = 'hump-paint';
  mesh.receiveShadow = true;
  mesh.renderOrder = DRAW_ORDER.roadPaint;
  mesh.layers.mask = paint.layers.mask;
  const counts = stripes.map((some) => some.reduce((sum, stripe) => sum + stripe.getAttribute('position').count, 0));
  const middles = counts.flatMap((count, block) => Array.from({ length: count }, () => blocks[block]?.middle ?? 0));
  return { mesh, lifting: buildLifting(made, counts, { full: spots.map(humpFull), arm: spots.map((at, k) => at - (middles[k] ?? at)), side: spots.map((at, k) => { const { x, z, nx, nz } = frameAlong(track, at, frame); return (here.getX(k) - x) * nx + (here.getZ(k) - z) * nz; }), along: spots.map((at) => alongAt(track, at)) }, MOST) };
}

interface Piece {
  readonly work: Steelwork;
  readonly hidden: number;
  readonly tone?: (above: number) => Triple;
}

function piecesOf(track: Track, { from, to, middle }: HumpBlock, first: boolean): { readonly cast: Piece[]; readonly steel: Piece[] } {
  const { gap, crust, slab, pillar, wall, rail, seal, guides, hidden } = HUMP_DECK, { tx, tz } = frameAlong(track, middle, frame), ahead: Triple = [tx, 0, tz], ends = [from + gap, to - gap] as const, long = ends[1] - ends[0];
  const spot = (station: number, lateral: number, above: number): Triple => {
    const { x, z, nx, nz } = frameAlong(track, station, frame);
    return [x + nx * lateral, above, z + nz * lateral];
  };
  const layer = (half: number, inset: number, top: number, foot: number, metres?: number): Steelwork => {
    const made = new Steelwork();
    made.member(spot(middle, 0, -foot), spot(middle, 0, -top), { wide: half * 2, deep: long - inset * 2, up: ahead, caps: false, ...(metres ? { metres } : {}) });
    return made;
  };
  const seals = new Steelwork(), walls = new Steelwork(), rods = new Steelwork(), rails = new Steelwork(), front = ends[0] + pillar.inset;
  for (const [station, sign] of [[ends[0], 1], [ends[1], -1]] as const) seals.member(spot(station + sign * seal.wide / 2, -seal.half, seal.lift - seal.thick / 2), spot(station + sign * seal.wide / 2, seal.half, seal.lift - seal.thick / 2), { wide: seal.wide, deep: seal.thick, up: UP });
  for (const lateral of guides.laterals) rods.member(spot(front, lateral, -pillar.to), spot(front, lateral, -slab.to), { wide: guides.wide, deep: guides.thick, up: ahead, skins: [SKIN.plate, SKIN.plate, SKIN.plate] });
  if (!first) for (const side of [-1, 1]) {
    const beside = (lateral: number, above: number): readonly [Triple, Triple] => [spot(ends[0], side * lateral, above), spot(ends[1], side * lateral, above)];
    walls.member(...beside(wall.lateral, (wall.tall - wall.foot) / 2), { wide: wall.thick, deep: wall.tall + wall.foot, up: UP });
    walls.member(...beside(wall.lateral, wall.tall + wall.coping[1] / 2), { wide: wall.coping[0], deep: wall.coping[1], up: UP });
    rails.member(...beside(rail.lateral, rail.high), { wide: rail.beam[0], deep: rail.beam[1], up: UP });
    for (const share of rail.posts) rails.member(spot(lerp(from, to, share), side * rail.lateral, wall.tall), spot(lerp(from, to, share), side * rail.lateral, rail.high), { wide: rail.post[0], deep: rail.post[1], up: ahead });
  }
  const earthy = (above: number): Triple => {
    const share = smoothstep(pillar.darkens[0], pillar.darkens[1], -above), blend = (k: 0 | 1 | 2): number => lerp(pillar.tone[k], pillar.foot[k], share);
    return [blend(0), blend(1), blend(2)];
  };
  return {
    cast: [
      { work: layer(crust.half, 0, crust.from, crust.to), hidden: 0, tone: () => crust.tone },
      { work: layer(slab.half, slab.inset, crust.to, slab.to), hidden: 0, tone: () => slab.tone },
      { work: layer(pillar.half, pillar.inset, slab.to, pillar.to, pillar.metres), hidden: 0, tone: earthy },
      { work: seals, hidden: 0, tone: () => seal.tone },
      { work: walls, hidden, tone: () => wall.tone },
    ],
    steel: [{ work: rods, hidden: 0, tone: () => guides.tone }, { work: rails, hidden }],
  };
}

function solidPart(track: Track, blocks: readonly HumpBlock[], pieces: readonly (readonly Piece[])[], material: THREE.Material, name: string): HumpPart {
  const made: THREE.BufferGeometry[] = [], full: number[] = [], sunk: number[] = [], arm: number[] = [], side: number[] = [], counts = blocks.map(({ middle }, block) => {
    const { x, z, tx, tz, nx, nz } = frameAlong(track, middle, frame);
    let corners = 0;
    for (const { work, hidden, tone } of pieces[block] ?? []) {
      if (work.corners === 0) continue;
      const geometry = work.geometry(HERE, false), position = geometry.getAttribute('position'), tones: number[] = [];
      for (let k = 0; k < position.count; k++) {
        const station = middle + (position.getX(k) - x) * tx + (position.getZ(k) - z) * tz, above = position.getY(k);
        tones.push(...(tone?.(above) ?? [1, 1, 1]));
        position.setY(k, above + floorAt(track, station));
        full.push(humpFull(station));
        sunk.push(hidden);
        arm.push(station - middle);
        side.push((position.getX(k) - x) * nx + (position.getZ(k) - z) * nz);
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
      geometry.setAttribute('aLock', new THREE.Float32BufferAttribute(new Float32Array(position.count), 1));
      made.push(geometry);
      corners += position.count;
    }
    return corners;
  });
  const whole = mergeGeometries(made), lifts: LiftCorners = { full, sunk, arm, side }, mesh = new THREE.Mesh(whole, material);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, lifting: buildLifting(whole, counts, lifts, MOST) };
}

export function planHump(track: Track, { cast, steel }: HumpSkins, firstDash: number): { readonly blocks: readonly HumpBlock[]; readonly parts: readonly HumpPart[]; readonly paint: THREE.Mesh | null } {
  const blocks = humpBlocks(), pieces = blocks.map((block, i) => piecesOf(track, block, i < HUMP_DECK.shoulder || i >= blocks.length - HUMP_DECK.shoulder));
  const top = roadTop(track, blocks), paint = paintTop(track, blocks, firstDash);
  const solid = [solidPart(track, blocks, pieces.map((some) => some.cast), cast, 'hump-pillars'), solidPart(track, blocks, pieces.map((some) => some.steel), steel, 'hump-steel')];
  return { blocks, parts: [top, paint, ...solid].filter((part) => part !== null), paint: paint?.mesh ?? null };
}
