import * as THREE from 'three';
import { fillTexture } from '../render/pictures.ts';
import type { TrafficModelName } from './traffic-lamps.ts';

export type RigName = Extract<TrafficModelName, 'van' | 'truck' | 'bus'>;
export type RigFace = 'left' | 'right' | 'front' | 'rear';
type Art = 'sign' | 'title' | 'name' | 'advert' | 'route' | 'disc';
type InkKind = 'company' | 'light' | 'amber' | 'disc' | 'board';

export interface Mark {
  readonly face: RigFace;
  readonly art: Art;
  readonly along: number;
  readonly y: number;
  readonly wide: number;
  readonly ink: InkKind;
}

export const RIG_SHEETS = {
  letters: 'mirage/traffic/letters.webp',
  shade: 'mirage/traffic/shade.webp',
  anisotropy: 8,
  shades: {
    size: 2048,
    scale: 170,
    views: {
      'bus-left': [0, 0, 1802, 405, 5.3, 2.622],
      'bus-right': [0, 405, 1802, 405, -5.3, 2.622],
      'truck-left': [0, 810, 1037, 459, 3.05, 2.88],
      'van-left': [1037, 810, 850, 313, 2.5, 1.96],
      'truck-front': [0, 1269, 449, 459, -1.32, 2.88],
      'truck-rear': [449, 1269, 449, 459, 1.32, 2.88],
      'bus-front': [898, 1269, 442, 405, -1.3, 2.622],
      'bus-rear': [1340, 1269, 442, 405, 1.3, 2.622],
      'van-front': [0, 1728, 340, 313, -1, 1.96],
      'van-rear': [340, 1728, 340, 313, 1, 1.96],
    },
  },
  arts: {
    size: 2048,
    cell: [1024, 432],
    title: [140, 300],
    strips: { top: 1728, high: 104, name: [0, 1024], advert: [1024, 820], route: [1844, 104], disc: [1948, 100] },
  },
} as const;

export const RIG_INKS = {
  companies: [
    [0xb0ac9f, 0x1d4a7a, 0xb8452a],
    [0xb9a878, 0x2f4a22, 0x9a5a24],
    [0xb0a07c, 0x741a1c, 0x1f4a56],
    [0xa9b0b0, 0x1f5a86, 0xc08a2a],
    [0xbdae84, 0x23406e, 0xa83226],
    [0xb5ad99, 0xb24a2c, 0x2f7a74],
    [0xb0935a, 0x2a2420, 0x8a281a],
    [0xadaeaa, 0xa0231d, 0x23272c],
  ],
  cabs: [0x1f4468, 0x4d5a2c, 0x5e1a1c, 0x7d95a0, 0xa8791f, 0xb3a98f, 0x8f3a1c, 0xa4a6a3],
  lines: [
    [0xb4ae9e, 0x8a2320, 0x93815c, 0xc0a24a, 0x2f4a22, 0x9c3a1e],
    [0xa7b1ac, 0x1f5a5e, 0xb39548, 0xb7a988, 0x741a1c, 0x1f4a56],
    [0xb4b2a6, 0x20507c, 0x7b9cb0, 0x8f2a24, 0xc9c0a8, 0xd0a844],
  ],
} as const;

const SIGN: Pick<Mark, 'art' | 'ink'> = { art: 'sign', ink: 'company' };

export const RIG_MARKS: Readonly<Record<RigName, readonly Mark[]>> = {
  truck: [
    { face: 'left', ...SIGN, along: -0.95, y: 1.87, wide: 3.5 },
    { face: 'right', ...SIGN, along: -0.95, y: 1.87, wide: 3.5 },
    { face: 'front', art: 'title', ink: 'company', along: 0, y: 2.42, wide: 1.8 },
    { face: 'left', art: 'title', ink: 'light', along: 2.03, y: 1.16, wide: 0.66 },
    { face: 'right', art: 'title', ink: 'light', along: 2.03, y: 1.16, wide: 0.66 },
    { face: 'rear', ...SIGN, along: 0.55, y: 2.16, wide: 0.76 },
    { face: 'rear', art: 'disc', ink: 'disc', along: -0.78, y: 1.08, wide: 0.19 },
  ],
  van: [
    { face: 'left', ...SIGN, along: -0.78, y: 1.2, wide: 2.1 },
    { face: 'right', ...SIGN, along: -0.78, y: 1.2, wide: 2.1 },
    { face: 'rear', art: 'title', ink: 'company', along: 0, y: 1.04, wide: 1.06 },
    { face: 'rear', art: 'disc', ink: 'disc', along: -0.52, y: 0.74, wide: 0.17 },
  ],
  bus: [
    { face: 'left', art: 'name', ink: 'light', along: -2.75, y: 1.185, wide: 2.2 },
    { face: 'right', art: 'name', ink: 'company', along: 0.4, y: 0.68, wide: 2.72 },
    { face: 'right', art: 'route', ink: 'amber', along: -2.1, y: 1.315, wide: 0.17 },
    { face: 'rear', art: 'route', ink: 'amber', along: 0.005, y: 2.395, wide: 0.19 },
    { face: 'rear', art: 'advert', ink: 'board', along: 0, y: 1.61, wide: 1.5 },
    { face: 'rear', art: 'name', ink: 'light', along: 0.01, y: 1.065, wide: 0.82 },
    { face: 'rear', art: 'disc', ink: 'disc', along: -0.64, y: 0.77, wide: 0.16 },
  ],
};

export const MOST_MARKS = 8;
export const MOST_INKS = 24;
export const COMPANIES = RIG_INKS.companies.length;
export const BUS_LINES = RIG_INKS.lines.length;

const FACES: Readonly<Record<RigFace, readonly [at: number, way: 1 | -1]>> = { left: [0, -1], right: [1, 1], front: [2, 1], rear: [3, -1] };
const INK_KINDS: Readonly<Record<InkKind, number>> = { company: 0, light: 1, amber: 2, disc: 3, board: 4 };
const SHARED_SIDE: Readonly<Record<RigName, boolean>> = { truck: true, van: true, bus: false };

export type ShadeView = keyof typeof RIG_SHEETS.shades.views;

export function shadeViewOf(name: RigName, face: RigFace): ShadeView {
  return `${name}-${face === 'right' && SHARED_SIDE[name] ? 'left' : face}` as ShadeView;
}

export function shadeWindow(name: RigName, face: RigFace): THREE.Vector4 {
  const { size, scale, views } = RIG_SHEETS.shades, [x, y, , , start, top] = views[shadeViewOf(name, face)], way = face === 'right' && SHARED_SIDE[name] ? FACES.left[1] : FACES[face][1];
  return new THREE.Vector4(way * scale / size, (x - start * way * scale) / size, (y + top * scale) / size, scale / size);
}

type Window = readonly [left: number, top: number, wide: number, high: number, nextColumn: number, nextRow: number];

export function artWindow(art: Art): Window {
  const { cell, title, strips } = RIG_SHEETS.arts;
  if (art === 'sign') return [0, 0, cell[0], cell[1], cell[0], cell[1]];
  if (art === 'title') return [0, title[0], cell[0], title[1] - title[0], cell[0], cell[1]];
  const [left, wide] = strips[art];
  return art === 'disc' ? [left, strips.top + (strips.high - wide) / 2, wide, wide, 0, 0] : [left, strips.top, wide, strips.high, 0, strips.high];
}

export interface MarkRow {
  readonly place: THREE.Vector4;
  readonly window: THREE.Vector4;
  readonly how: THREE.Vector4;
}

export function markRow({ face, art, along, y, wide, ink }: Mark): MarkRow {
  const [left, top, across, down, column, row] = artWindow(art), { size } = RIG_SHEETS.arts, [at, way] = FACES[face], high = wide * down / across;
  return {
    place: new THREE.Vector4(along, y, way / wide, 1 / high),
    window: new THREE.Vector4(left / size, top / size, across / size, down / size),
    how: new THREE.Vector4(at, column / size, row / size, INK_KINDS[ink]),
  };
}

const NOWHERE: MarkRow = { place: new THREE.Vector4(0, -9, 1, 1), window: new THREE.Vector4(), how: new THREE.Vector4(-1, 0, 0, 0) };

export function markRows(name: RigName): MarkRow[] {
  return Array.from({ length: MOST_MARKS }, (_, i) => {
    const mark = RIG_MARKS[name][i];
    return mark ? markRow(mark) : NOWHERE;
  });
}

export function inksOf(name: RigName): THREE.Color[] {
  const rows: readonly (readonly number[])[] = name === 'bus' ? RIG_INKS.lines : RIG_INKS.companies, flat = rows.flat();
  return Array.from({ length: MOST_INKS }, (_, i) => new THREE.Color(flat[i] ?? 0));
}

export interface RigSheets {
  readonly letters: THREE.Texture;
  readonly shade: THREE.Texture;
}

function sheet(format: THREE.PixelFormat): THREE.Texture {
  const texture = new THREE.Texture();
  texture.format = format;
  texture.flipY = false;
  texture.anisotropy = RIG_SHEETS.anisotropy;
  return texture;
}

let sheets: RigSheets | null = null, arriving: Promise<unknown> | null = null;

export function rigSheets(): RigSheets {
  sheets ??= { letters: sheet(THREE.RGFormat), shade: sheet(THREE.RedFormat) };
  return sheets;
}

export function loadRigSheets(): Promise<unknown> {
  const { letters, shade } = rigSheets();
  arriving ??= Promise.all([fillTexture(letters, RIG_SHEETS.letters).loaded, fillTexture(shade, RIG_SHEETS.shade).loaded]).catch((error: unknown) => {
    arriving = null;
    throw error;
  });
  return arriving;
}
