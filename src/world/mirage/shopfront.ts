import * as THREE from 'three';
import { finish, type MirageUniforms } from './finish.ts';
import { FRONTAGE, type Blade, type ShopFront, type StreetPlan } from './frontage.ts';
import type { Part } from './parts.ts';
import { SHOPS, type SignKind } from './shop-list.ts';
import { SHOP_SHEET, shopSigns } from './signs.ts';
import { Solid, type Triple } from './solid.ts';

export const SHOPFRONT = {
  glow: { box: 1.35, board: 0.5, letters: 1.2 } satisfies Readonly<Record<SignKind, number>>,
  light: [1, 0.86, 0.68],
  aspect: SHOP_SHEET.width / SHOP_SHEET.height,
  steel: [0.07, 0.07, 0.072],
  cloth: { rough: 0.95, through: [0.2, 0.15, 0.1] },
  base: 0.16,
} as const;

interface Quads { readonly positions: number[]; readonly normals: number[]; readonly uvs: number[]; readonly glows: number[] }

function addQuad(into: Quads, corners: readonly Triple[], uvs: readonly (readonly [number, number])[], normal: Triple, glow: number): void {
  for (const i of [0, 1, 2, 0, 2, 3]) {
    into.positions.push(...(corners[i] ?? normal));
    into.uvs.push(...(uvs[i] ?? [0, 0]));
    into.normals.push(...normal);
    into.glows.push(glow);
  }
}

export function sheetCell(index: number): readonly [number, number, number, number] {
  const { columns, rows } = SHOP_SHEET, column = index % columns, row = Math.floor(index / columns) % rows, inset = 0.002;
  return [column / columns + inset, 1 - (row + 1) / rows + inset, (column + 1) / columns - inset, 1 - row / rows - inset];
}

function boardSign(into: Quads, front: ShopFront): void {
  const { sign, fascia } = FRONTAGE, { aspect, glow, base } = SHOPFRONT, wide = Math.min(front.width * sign.share, sign.height * aspect), high = wide / aspect, middle = base + (fascia.low + fascia.high) / 2, [left, low, right, top] = sheetCell(front.index);
  const corner = (across: number, y: number): Triple => {
    const [x, z] = front.stand.at(front.across + across, front.front + sign.out);
    return [x, middle + y, z];
  };
  addQuad(into, [corner(-wide / 2, -high / 2), corner(wide / 2, -high / 2), corner(wide / 2, high / 2), corner(-wide / 2, high / 2)], [[left, low], [right, low], [right, top], [left, top]], [Math.sin(front.yaw), 0, Math.cos(front.yaw)], front.open ? glow[front.shop.kind] : 0);
}

function bladeSign(into: Quads, metal: Part[], blade: Blade): void {
  const { width, height } = FRONTAGE.blade, { glow, steel } = SHOPFRONT, [left, low, right, top] = sheetCell(blade.index), middle = blade.front + 0.22 + width / 2, thick = 0.16, shop = SHOPS[blade.index];
  metal.push(blade.stand.part(blade.across, middle, blade.low + height / 2, [thick - 0.02, height + 0.08, width + 0.08], steel));
  for (const y of [0.4, height - 0.4]) metal.push(blade.stand.part(blade.across, blade.front + 0.14, blade.low + y, [0.05, 0.05, 0.34], steel));
  for (const side of [-1, 1]) {
    const corner = (forward: number, y: number): Triple => {
      const [x, z] = blade.stand.at(blade.across + side * thick / 2, middle + forward);
      return [x, blade.low + y, z];
    };
    addQuad(into, [corner(-side * -width / 2, 0), corner(-side * width / 2, 0), corner(-side * width / 2, height), corner(-side * -width / 2, height)], [[left, top], [left, low], [right, low], [right, top]], [Math.cos(blade.yaw) * side, 0, -Math.sin(blade.yaw) * side], shop ? glow[shop.kind] : 0);
  }
}

const inkOf = (hex: string): Triple => {
  const colour = new THREE.Color(hex);
  return [colour.r, colour.g, colour.b];
};

function awning(cloth: Solid, metal: Part[], front: ShopFront): void {
  const colours = front.shop.awning;
  if (!colours || !front.open) return;
  const { top, drop, reach, valance, stripe } = FRONTAGE.awning, { base, steel } = SHOPFRONT, wide = front.width - FRONTAGE.pilaster - 0.1, count = Math.round(wide / stripe), low = top - drop;
  const spot = (across: number, forward: number, y: number): Triple => {
    const [x, z] = front.stand.at(front.across + across, front.front + forward);
    return [x, base + y, z];
  };
  for (let k = 0; k < count; k++) {
    const a = -wide / 2 + wide * k / count, b = -wide / 2 + wide * (k + 1) / count, skin = { colour: inkOf(colours[k % 2 === 0 ? 0 : 1]) }, uvs = [[0, 0], [0, 1], [1, 1], [1, 0]] as const, hang = valance * (k % 2 === 0 ? 1 : 0.86);
    cloth.face([spot(a, reach, low), spot(b, reach, low), spot(b, 0, top), spot(a, 0, top)], uvs, skin);
    cloth.face([spot(a, reach, low - hang), spot(b, reach, low - hang), spot(b, reach, low), spot(a, reach, low)], uvs, skin);
  }
  for (const side of [-1, 1]) cloth.face([spot(side * wide / 2, 0, top), spot(side * wide / 2, 0, low), spot(side * wide / 2, reach, low)], [[0, 1], [0, 0], [1, 0]], { colour: inkOf(colours[0]) });
  metal.push(front.stand.part(front.across, front.front + reach, base + low, [wide, 0.045, 0.045], steel));
}

export interface ShopMeshes {
  readonly meshes: THREE.Mesh[];
  readonly metal: Part[];
}

export function buildShopfronts(street: StreetPlan, shared: MirageUniforms): ShopMeshes {
  const quads: Quads = { positions: [], normals: [], uvs: [], glows: [] }, cloth = new Solid(), metal: Part[] = [], { light } = SHOPFRONT;
  for (const front of street.shops) {
    boardSign(quads, front);
    awning(cloth, metal, front);
  }
  for (const blade of street.blades) bladeSign(quads, metal, blade);
  const signs = new THREE.BufferGeometry();
  signs.setAttribute('position', new THREE.Float32BufferAttribute(quads.positions, 3));
  signs.setAttribute('normal', new THREE.Float32BufferAttribute(quads.normals, 3));
  signs.setAttribute('uv', new THREE.Float32BufferAttribute(quads.uvs, 2));
  signs.setAttribute('aGlow', new THREE.Float32BufferAttribute(quads.glows, 1));
  const board = finish(new THREE.MeshStandardMaterial({ map: shopSigns(), roughness: 0.5 }), shared, 'shop-sign', {
    world: 'night', vertex: { declare: 'attribute float aGlow;\nvarying float vSignGlow;', body: 'vSignGlow = aGlow;' }, declare: 'varying float vSignGlow;',
    fragment: `totalEmissiveRadiance += diffuseColor.rgb * vec3(${light.join(', ')}) * (vSignGlow + 0.06);`,
  });
  const fabric = finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: SHOPFRONT.cloth.rough, side: THREE.DoubleSide }), shared, 'awning', {
    world: 'night', fragment: `totalEmissiveRadiance += diffuseColor.rgb * vec3(${SHOPFRONT.cloth.through.join(', ')});`,
  });
  return { meshes: [new THREE.Mesh(signs, board), new THREE.Mesh(cloth.geometry(), fabric)], metal };
}
