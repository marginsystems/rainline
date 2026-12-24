import * as THREE from 'three';
import { glslNumber } from './glsl.ts';

export const TOWN_BAYS = {
  storey: 3.1,
  storeys: 8,
  sides: 4,
  bins: 72,
  half: 9,
  widest: 1.25,
  shutters: { u: [-0.001, 0.657], v: [0.827, 0.911] },
  joins: 0.12,
  beside: 0.25,
  least: 0.25,
  pair: 0.6,
  upright: 0.5,
  glass: 0.5,
  walls: { tall: 26, apart: 0.35, plaster: 0.5, least: 0.4 },
} as const;

export interface Bay {
  readonly side: number;
  readonly storey: number;
  readonly low: number;
  readonly high: number;
  readonly sill: number;
  readonly head: number;
  readonly shut: boolean;
  readonly leaved: boolean;
}

export const sideOf = (x: number, z: number): number => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 2 : 3) : z > 0 ? 0 : 1);

const rowOf = (side: number, storey: number): number => side * TOWN_BAYS.storeys + storey;

function joined(bays: readonly Bay[], gap: number): Bay[] {
  const out: Bay[] = [];
  for (const bay of [...bays].sort((a, b) => rowOf(a.side, a.storey) - rowOf(b.side, b.storey) || a.low - b.low)) {
    const last = out.at(-1);
    if (last && last.side === bay.side && last.storey === bay.storey && bay.low <= last.high + gap) out[out.length - 1] = { ...last, high: Math.max(last.high, bay.high), sill: Math.min(last.sill, bay.sill), head: Math.max(last.head, bay.head) };
    else out.push(bay);
  }
  return out;
}

export function baysOf(geometry: THREE.BufferGeometry): Bay[] {
  const { storey: tall, storeys, shutters, joins, beside, least, pair, upright, glass } = TOWN_BAYS, index = geometry.getIndex();
  const [position, normal, uv, tone] = [geometry.getAttribute('position'), geometry.getAttribute('normal'), geometry.getAttribute('uv'), geometry.getAttribute('color')], panes: Bay[] = [], leaves: Bay[] = [];
  if (!index || !tone) return [];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)], first = corners[0] ?? 0;
    if (Math.abs(normal.getY(first)) > upright) continue;
    const pane = corners.every((v) => tone.getZ(v) > glass), leaf = !pane && corners.every((v) => uv.getX(v) > shutters.u[0] && uv.getX(v) < shutters.u[1] && uv.getY(v) > shutters.v[0] && uv.getY(v) < shutters.v[1]);
    if (!pane && !leaf) continue;
    const side = sideOf(normal.getX(first), normal.getZ(first)), across = corners.map((v) => (side < 2 ? position.getX(v) : position.getZ(v))), up = corners.map((v) => position.getY(v));
    const low = Math.min(...across), high = Math.max(...across), foot = Math.min(...up), top = Math.max(...up), storey = Math.min(storeys - 1, Math.max(0, Math.floor((foot + top) / 2 / tall)));
    if (high - low < least || top < 0) continue;
    (pane ? panes : leaves).push({ side, storey, low, high, sill: foot - storey * tall, head: top - storey * tall, shut: leaf, leaved: false });
  }
  const hung = (pane: Bay): boolean => leaves.some((leaf) => leaf.side === pane.side && leaf.storey === pane.storey && Math.min(Math.abs(leaf.high - pane.low), Math.abs(leaf.low - pane.high)) < beside);
  const open = joined(panes, 0).map((pane) => ({ ...pane, leaved: hung(pane) })), shut = joined(leaves, joins).filter((leaf) => leaf.high - leaf.low > pair && !open.some((pane) => pane.side === leaf.side && pane.storey === leaf.storey && pane.low < leaf.high + joins && pane.high > leaf.low - joins));
  return [...open, ...shut];
}

export interface WallTop {
  readonly plane: number;
  readonly foot: number;
  readonly top: number;
}

export function topsOf(geometry: THREE.BufferGeometry): WallTop[][] {
  const { bins, half, sides, upright, walls } = TOWN_BAYS, index = geometry.getIndex(), [position, normal, tone] = [geometry.getAttribute('position'), geometry.getAttribute('normal'), geometry.getAttribute('color')], found = Array.from({ length: sides * bins }, (): WallTop[] => []);
  if (!index) return found;
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)], first = corners[0] ?? 0;
    if (Math.abs(normal.getY(first)) > upright || (tone && corners.some((v) => tone.getX(v) < walls.plaster))) continue;
    const side = sideOf(normal.getX(first), normal.getZ(first)), spots = corners.map((v) => [side < 2 ? position.getX(v) : position.getZ(v), position.getY(v)] as const), plane = side < 2 ? position.getZ(first) : position.getX(first);
    for (let bin = 0; bin < bins; bin++) {
      const at = (bin + 0.5) / bins * 2 * half - half, crossed = spots.flatMap(([u, y], k) => {
        const [next, high] = spots[(k + 1) % 3] ?? [u, y];
        return (u - at) * (next - at) > 0 || u === next ? [] : [y + (high - y) * (at - u) / (next - u)];
      });
      if (crossed.length < 2) continue;
      const foot = Math.min(...crossed), top = Math.max(...crossed), held = found[side * bins + bin] ?? [], same = held.findIndex((wall) => Math.abs(wall.plane - plane) < walls.apart), before = held[same];
      if (before) held[same] = { plane: before.plane, foot: Math.min(before.foot, foot), top: Math.max(before.top, top) };
      else held.push({ plane, foot, top });
    }
  }
  return found.map((held) => held.filter(({ foot, top }) => top - foot > walls.least).sort((a, b) => b.top - b.foot - a.top + a.foot).slice(0, 2));
}

const share = (value: number, most: number, steps: number): number => Math.round(Math.min(1, Math.max(0, value / most)) * steps);

export function bayCells(houses: readonly (readonly Bay[])[]): Uint8Array<ArrayBuffer> {
  const { bins, half, sides, storeys, storey: tall, widest } = TOWN_BAYS, cells = new Uint8Array(bins * houses.length * sides * storeys * 4);
  houses.forEach((bays, house) => {
    const rows = new Map<number, Bay[]>();
    for (const bay of bays) rows.set(rowOf(bay.side, bay.storey), [...rows.get(rowOf(bay.side, bay.storey)) ?? [], bay]);
    for (const [row, held] of rows) for (let bin = 0; bin < bins; bin++) {
      const at = (bin + 0.5) / bins * 2 * half - half, away = ({ low, high }: Bay): number => Math.max(low - at, at - high), nearest = held.reduce((best, bay) => (away(bay) < away(best) ? bay : best));
      cells.set([share((nearest.low + nearest.high) / 2 + half, half * 2, 255), share((nearest.high - nearest.low) / 2, widest, 127) + (nearest.shut ? 128 : 0), share(nearest.sill, tall, 127) * 2 + (nearest.leaved ? 1 : 0), share(nearest.head, tall, 255)], ((house * sides * storeys + row) * bins + bin) * 4);
    }
  });
  return cells;
}

export function topCells(houses: readonly (readonly (readonly WallTop[])[])[]): Uint8Array<ArrayBuffer> {
  const { bins, half, sides, walls } = TOWN_BAYS, cells = new Uint8Array(bins * houses.length * sides * 4);
  houses.forEach((tops, house) => {
    for (let side = 0; side < sides; side++) {
      const row = tops.slice(side * bins, (side + 1) * bins), filled = row.flatMap((held, bin) => (held.length > 0 ? [bin] : []));
      if (filled.length === 0) continue;
      for (let bin = 0; bin < bins; bin++) {
        const near = filled.reduce((best, other) => (Math.abs(other - bin) < Math.abs(best - bin) ? other : best)), [front, back = front] = row[near] ?? [];
        if (front && back) cells.set([share(front.top, walls.tall, 255), share(front.plane + half, half * 2, 255), share(back.top, walls.tall, 255), share(back.plane + half, half * 2, 255)], ((house * sides + side) * bins + bin) * 4);
      }
    }
  });
  return cells;
}

export function baySheet(geometries: readonly (THREE.BufferGeometry | undefined)[], walls: readonly (THREE.BufferGeometry | undefined)[] = geometries): THREE.DataTexture {
  const { bins, sides, storeys } = TOWN_BAYS, bays = bayCells(geometries.map((geometry) => (geometry ? baysOf(geometry) : []))), tops = topCells(walls.map((geometry) => (geometry ? topsOf(geometry) : []))), cells = new Uint8Array(bays.length + tops.length);
  cells.set(bays);
  cells.set(tops, bays.length);
  const sheet = new THREE.DataTexture(cells, bins, geometries.length * sides * (storeys + 1));
  sheet.needsUpdate = true;
  return sheet;
}

const { storey, storeys, sides, bins, half, widest, walls } = TOWN_BAYS, n = glslNumber;

export const BAY_PARS = 'uniform sampler2D tTownBays;';

export const BAY_GLSL = `bool townAcross = abs(vTownWay.x) > abs(vTownWay.z);
float townU = townAcross ? vTownSpot.z : vTownSpot.x, townY = vTownSpot.y, townFace = townAcross ? (vTownWay.x > 0.0 ? 2.0 : 3.0) : (vTownWay.z > 0.0 ? 0.0 : 1.0);
float townStorey = clamp(floor(townY / ${n(storey)}), 0.0, ${n(storeys - 1)}), townRise = townY - townStorey * ${n(storey)};
float townRow = floor(vTownSpot.w + 0.5) * ${n(sides)} + townFace, townPlane = townAcross ? vTownSpot.x : vTownSpot.z;
int townBin = int(clamp((townU + ${n(half)}) * ${n(bins / half / 2)}, 0.0, ${n(bins - 1)})), townLast = textureSize(tTownBays, 0).y / ${storeys + 1} * ${storeys} + int(townRow);
vec4 townBay = texelFetch(tTownBays, ivec2(townBin, int(townRow * ${n(storeys)} + townStorey)), 0), townTops = texelFetch(tTownBays, ivec2(townBin, townLast), 0);
float townTop = (abs(townPlane + ${n(half)} - townTops.g * ${n(half * 2)}) <= abs(townPlane + ${n(half)} - townTops.a * ${n(half * 2)}) ? townTops.r : townTops.b) * ${n(walls.tall)}, townDrop = townTop - townY;
float townShut = step(0.501, townBay.g), townHalf = (townBay.g * 255.0 - townShut * 128.0) * ${n(widest)} / 127.0;
float townMiddle = townBay.r * ${n(half * 2)} - ${n(half)}, townOff = townU - townMiddle, townLedge = floor(townBay.b * 255.0 + 0.5), townLeaved = mod(townLedge, 2.0), townSill = (townLedge - townLeaved) * ${n(storey / 254)}, townHead = townBay.a * ${n(storey)}, townFound = step(0.01, townBay.a);`;
