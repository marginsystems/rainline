import * as THREE from 'three';
import type { MirageUniforms } from './finish.ts';
import type { ShopFront } from './frontage.ts';
import type { ShopNight } from './shop-list.ts';
import { addQuad, sheetGeometry, SHOPFRONT, signMaterial, type Quads } from './shopfront.ts';
import { paintedTexture } from './signs.ts';
import type { Triple } from './solid.ts';

export const STREET_FLAGS = {
  name: 'street-flags',
  sheet: { columns: 4, rows: 2, cell: 256, rim: 11, line: 6, inset: 0.004, dark: '#0b0a09' },
  box: { size: 0.98, thick: 0.17, gap: 0.42, middle: 4.2, aside: 0.32 },
  arm: { wide: 0.05, high: 0.05 },
  glow: { open: 0.34, display: 0.26, shutter: 0 } satisfies Readonly<Record<ShopNight, number>>,
} as const;

type Shape = 'cross' | 'cup' | 'cone' | 'slice' | 'star' | 'glass' | 'loaf';

export interface Flag {
  readonly word: string;
  readonly ground: string;
  readonly ink: string;
  readonly shape: Shape;
  readonly shops: readonly string[];
}

export const FLAGS: readonly Flag[] = [
  { word: '', ground: '#05321d', ink: '#3fdc82', shape: 'cross', shops: ['Farmacia'] },
  { word: 'BAR', ground: '#a8180e', ink: '#fff0cc', shape: 'cup', shops: ['BAR TRAMONTO', 'TABACCHI'] },
  { word: 'GELATI', ground: '#fbe2b8', ink: '#b3202c', shape: 'cone', shops: ['Gelateria'] },
  { word: 'PIZZA', ground: '#f2a323', ink: '#5b1109', shape: 'slice', shops: ['Pizzeria Luna'] },
  { word: 'HOTEL', ground: '#0f5c3a', ink: '#fff0c6', shape: 'star', shops: ['HOTEL MAREA'] },
  { word: 'VINI', ground: '#6a0e1c', ink: '#ffcf7a', shape: 'glass', shops: ['Enoteca', 'Trattoria Golfo'] },
  { word: 'CAFFÈ', ground: '#f7e3b4', ink: '#4a1e0b', shape: 'cup', shops: ['CAFFÈ PONENTE'] },
  { word: 'PANE', ground: '#d07c17', ink: '#fff4d6', shape: 'loaf', shops: ['PANIFICIO', 'Alimentari'] },
];

type Point = readonly [number, number];

const OUTLINES: Readonly<Record<Shape, readonly (readonly Point[])[]>> = {
  cross: [[[0.39, 0.16], [0.61, 0.16], [0.61, 0.39], [0.84, 0.39], [0.84, 0.61], [0.61, 0.61], [0.61, 0.84], [0.39, 0.84], [0.39, 0.61], [0.16, 0.61], [0.16, 0.39], [0.39, 0.39]]],
  cup: [[[0.3, 0.24], [0.64, 0.24], [0.6, 0.46], [0.53, 0.52], [0.41, 0.52], [0.34, 0.46]], [[0.66, 0.28], [0.75, 0.3], [0.72, 0.42], [0.62, 0.44], [0.63, 0.4], [0.69, 0.38], [0.7, 0.33], [0.65, 0.32]], [[0.26, 0.55], [0.68, 0.55], [0.64, 0.59], [0.3, 0.59]]],
  cone: [[[0.4, 0.34], [0.6, 0.34], [0.5, 0.62]], [[0.37, 0.31], [0.38, 0.22], [0.45, 0.16], [0.55, 0.16], [0.62, 0.22], [0.63, 0.31]]],
  slice: [[[0.28, 0.24], [0.72, 0.24], [0.5, 0.6]], [[0.26, 0.17], [0.74, 0.17], [0.76, 0.21], [0.24, 0.21]]],
  star: [[[0.5, 0.14], [0.56, 0.31], [0.74, 0.31], [0.6, 0.42], [0.65, 0.59], [0.5, 0.49], [0.35, 0.59], [0.4, 0.42], [0.26, 0.31], [0.44, 0.31]]],
  glass: [[[0.36, 0.15], [0.64, 0.15], [0.62, 0.32], [0.54, 0.4], [0.52, 0.4], [0.52, 0.55], [0.61, 0.59], [0.39, 0.59], [0.48, 0.55], [0.48, 0.4], [0.46, 0.4], [0.38, 0.32]]],
  loaf: [[[0.2, 0.5], [0.22, 0.36], [0.32, 0.26], [0.5, 0.22], [0.68, 0.26], [0.78, 0.36], [0.8, 0.5], [0.72, 0.56], [0.28, 0.56]]],
};

export const flagSheet = (): THREE.CanvasTexture => {
  const { columns, rows, cell, rim, line, dark } = STREET_FLAGS.sheet;
  return paintedTexture(columns * cell, rows * cell, (context) => {
    context.fillStyle = dark;
    context.fillRect(0, 0, columns * cell, rows * cell);
    FLAGS.forEach(({ word, ground, ink, shape }, i) => {
      const left = (i % columns) * cell, top = Math.floor(i / columns) * cell;
      context.fillStyle = ground;
      context.fillRect(left + rim, top + rim, cell - rim * 2, cell - rim * 2);
      context.strokeStyle = ink;
      context.lineWidth = line;
      context.strokeRect(left + rim * 2.2, top + rim * 2.2, cell - rim * 4.4, cell - rim * 4.4);
      context.fillStyle = ink;
      for (const outline of OUTLINES[shape]) {
        context.beginPath();
        for (const [x, y] of outline) context.lineTo(left + x * cell, top + y * cell);
        context.closePath();
        context.fill();
      }
      if (!word) return;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = "700 66px 'Helvetica Neue', Arial, sans-serif";
      context.fillText(word, left + cell / 2, top + cell * 0.74, cell - rim * 7);
    });
  });
};

export const flagOf = (shop: string): number => FLAGS.findIndex(({ shops }) => shops.includes(shop));

export function flagCell(index: number): readonly [number, number, number, number] {
  const { columns, rows, inset } = STREET_FLAGS.sheet, column = index % columns, row = Math.floor(index / columns);
  return [column / columns + inset, 1 - (row + 1) / rows + inset, (column + 1) / columns - inset, 1 - row / rows - inset];
}

export function planFlags(shops: readonly ShopFront[]): Quads {
  const quads: Quads = { positions: [], normals: [], uvs: [], glows: [] }, { box: { size, thick, gap, middle, aside }, arm, glow } = STREET_FLAGS, low = SHOPFRONT.base + middle - size / 2, high = low + size;
  for (const front of shops) {
    const index = flagOf(front.shop.name), power = glow[front.shop.night];
    if (index < 0 || !front.open || power === 0) continue;
    const [left, foot, right, top] = flagCell(index), dark = [left, foot] as const, across = front.across + front.width / 2 - aside, inner = front.front + gap, outer = inner + size, side = [Math.cos(front.yaw), -Math.sin(front.yaw)] as const, way = [Math.sin(front.yaw), Math.cos(front.yaw)] as const;
    const spot = (off: number, forward: number, y: number): Triple => {
      const [x, z] = front.stand.at(across + off, forward);
      return [x, y, z];
    };
    for (const turn of [-1, 1]) {
      const off = turn * thick / 2, [from, to] = turn > 0 ? [outer, inner] : [inner, outer], normal: Triple = [side[0] * turn, 0, side[1] * turn];
      addQuad(quads, [spot(off, from, low), spot(off, to, low), spot(off, to, high), spot(off, from, high)], [[left, foot], [right, foot], [right, top], [left, top]], normal, power);
      const reach = turn * arm.wide / 2, [near, far] = turn > 0 ? [inner, front.front] : [front.front, inner], hang = high - arm.high * 3;
      addQuad(quads, [spot(reach, near, hang), spot(reach, far, hang), spot(reach, far, hang + arm.high), spot(reach, near, hang + arm.high)], [dark, dark, dark, dark], normal, 0);
    }
    const rim = [dark, dark, dark, dark], half = thick / 2;
    addQuad(quads, [spot(-half, outer, low), spot(half, outer, low), spot(half, outer, high), spot(-half, outer, high)], rim, [way[0], 0, way[1]], 0);
    addQuad(quads, [spot(-half, inner, low), spot(half, inner, low), spot(half, outer, low), spot(-half, outer, low)], rim, [0, -1, 0], 0);
    addQuad(quads, [spot(-half, outer, high), spot(half, outer, high), spot(half, inner, high), spot(-half, inner, high)], rim, [0, 1, 0], 0);
  }
  return quads;
}

export function buildFlags(shops: readonly ShopFront[], shared: MirageUniforms): THREE.Mesh {
  const mesh = new THREE.Mesh(sheetGeometry(planFlags(shops)), signMaterial(shared, flagSheet(), 'shop-sign'));
  mesh.name = STREET_FLAGS.name;
  return mesh;
}
