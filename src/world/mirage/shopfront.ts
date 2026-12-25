import * as THREE from 'three';
import { POINT_SCALE } from '../../render/point-size.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import { FRONTAGE, type Blade, type ShopFront, type StreetPlan } from './frontage.ts';
import type { Part } from './parts.ts';
import { SHOPS, type ShopNight, type ShopSign, type SignKind } from './shop-list.ts';
import type { RetainingPlan } from './retaining.ts';
import { posterSheet, SHOP_SHEET } from './signs.ts';
import { posterCell, STREET, type Furniture } from './street.ts';
import { Solid, type Triple } from './solid.ts';

export const SHOPFRONT = {
  glow: { box: 0.23, board: 0.2, letters: 0.34 } satisfies Readonly<Record<SignKind, number>>,
  hours: { open: 1, display: 0.75, shutter: 0 } satisfies Readonly<Record<ShopNight, number>>,
  light: [1, 0.86, 0.66],
  aspect: SHOP_SHEET.width / SHOP_SHEET.height,
  steel: [0.07, 0.07, 0.072],
  cloth: { rough: 0.95, wet: 0.62, through: [0.4, 0.25, 0.12] },
  base: 0.16,
} as const;

export interface Quads { readonly positions: number[]; readonly normals: number[]; readonly uvs: number[]; readonly glows: number[] }

export function addQuad(into: Quads, corners: readonly Triple[], uvs: readonly (readonly [number, number])[], normal: Triple, glow: number): void {
  for (const i of [0, 1, 2, 0, 2, 3]) {
    into.positions.push(...(corners[i] ?? normal));
    into.uvs.push(...(uvs[i] ?? [0, 0]));
    into.normals.push(...normal);
    into.glows.push(glow);
  }
}

export const signGlow = ({ kind, night }: ShopSign, open: boolean): number => open ? SHOPFRONT.glow[kind] * SHOPFRONT.hours[night] : 0;

export function sheetCell(index: number): readonly [number, number, number, number] {
  const { columns, rows } = SHOP_SHEET, column = index % columns, row = Math.floor(index / columns) % rows, inset = 0.002;
  return [column / columns + inset, 1 - (row + 1) / rows + inset, (column + 1) / columns - inset, 1 - row / rows - inset];
}

function boardSign(into: Quads, front: ShopFront): void {
  const { sign, fascia } = FRONTAGE, { aspect, base } = SHOPFRONT, wide = Math.min(front.width * sign.share, sign.height * aspect), high = wide / aspect, middle = base + (fascia.low + fascia.high) / 2, [left, low, right, top] = sheetCell(front.index);
  const corner = (across: number, y: number): Triple => {
    const [x, z] = front.stand.at(front.across + across, front.front + sign.out);
    return [x, middle + y, z];
  };
  addQuad(into, [corner(-wide / 2, -high / 2), corner(wide / 2, -high / 2), corner(wide / 2, high / 2), corner(-wide / 2, high / 2)], [[left, low], [right, low], [right, top], [left, top]], [Math.sin(front.yaw), 0, Math.cos(front.yaw)], signGlow(front.shop, front.open));
}

function bladeSign(into: Quads, metal: Part[], blade: Blade): void {
  const { width, height } = FRONTAGE.blade, { steel } = SHOPFRONT, [left, low, right, top] = sheetCell(blade.index), middle = blade.front + 0.22 + width / 2, thick = 0.16, shop = SHOPS[blade.index];
  metal.push(blade.stand.part(blade.across, middle, blade.low + height / 2, [thick - 0.02, height + 0.08, width + 0.08], steel));
  for (const y of [0.4, height - 0.4]) metal.push(blade.stand.part(blade.across, blade.front + 0.14, blade.low + y, [0.05, 0.05, 0.34], steel));
  for (const side of [-1, 1]) {
    const corner = (forward: number, y: number): Triple => {
      const [x, z] = blade.stand.at(blade.across + side * thick / 2, middle + forward);
      return [x, blade.low + y, z];
    };
    addQuad(into, [corner(-side * -width / 2, 0), corner(-side * width / 2, 0), corner(-side * width / 2, height), corner(-side * -width / 2, height)], [[left, top], [left, low], [right, low], [right, top]], [Math.cos(blade.yaw) * side, 0, -Math.sin(blade.yaw) * side], shop ? signGlow(shop, blade.open) : 0);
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

export function sheetGeometry(quads: Quads): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(quads.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(quads.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(quads.uvs, 2));
  geometry.setAttribute('aGlow', new THREE.Float32BufferAttribute(quads.glows, 1));
  return geometry;
}

export const signMaterial = (shared: MirageUniforms, map: THREE.Texture, key: string): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ map, roughness: 0.5 }), shared, key, {
  world: 'night', vertex: { declare: 'attribute float aGlow;\nvarying float vSignGlow;', body: 'vSignGlow = aGlow;' }, declare: 'uniform float uPointScale;\nvarying float vSignGlow;', uniforms: { uPointScale: POINT_SCALE },
  fragment: `diffuseColor.rgb = texture2D(map, vMapUv, log2(uPointScale)).rgb;
totalEmissiveRadiance += diffuseColor.rgb * vec3(${SHOPFRONT.light.join(', ')}) * (vSignGlow + 0.06);`,
});

const WET = `diffuseColor.rgb *= mix(1.0, ${glslNumber(SHOPFRONT.cloth.wet)}, uTurn);`;

export function wetCloth(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const before = material.onBeforeCompile, program = `${material.customProgramCacheKey()}-wet`;
  material.customProgramCacheKey = () => program;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${WET}`);
  };
  return material;
}

const facingOf = (corners: readonly Triple[]): Triple => {
  const [a, b, , d] = corners;
  if (!a || !b || !d) return [0, 1, 0];
  const x = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), z = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]), long = Math.hypot(x, z) || 1;
  return [x / long, 0, z / long];
};

export function streetSigns(retaining: RetainingPlan, furniture: Furniture, shared: MirageUniforms, sheet: THREE.Texture): THREE.Mesh[] {
  const blank = (): Quads => ({ positions: [], normals: [], uvs: [], glows: [] }), arches = blank(), posters = blank();
  for (const { corners, index, open } of retaining.fronts) {
    const [left, low, right, top] = sheetCell(index), shop = SHOPS[index];
    addQuad(arches, corners, [[left, low], [right, low], [right, top], [left, top]], facingOf(corners), shop ? signGlow(shop, open) * 0.8 : 0);
  }
  for (const { corners, index } of furniture.posters) {
    const [left, right] = posterCell(index);
    addQuad(posters, corners, [[left, 0], [right, 0], [right, 1], [left, 1]], facingOf(corners), STREET.poster.glow);
  }
  return [new THREE.Mesh(sheetGeometry(arches), signMaterial(shared, sheet, 'arch-sign')), new THREE.Mesh(sheetGeometry(posters), signMaterial(shared, posterSheet(), 'poster'))];
}

export interface ShopMeshes {
  readonly meshes: THREE.Mesh[];
  readonly metal: Part[];
}

export function buildShopfronts(street: StreetPlan, shared: MirageUniforms, sheet: THREE.Texture): ShopMeshes {
  const quads: Quads = { positions: [], normals: [], uvs: [], glows: [] }, cloth = new Solid(), metal: Part[] = [];
  for (const front of street.shops) {
    boardSign(quads, front);
    awning(cloth, metal, front);
  }
  for (const blade of street.blades) bladeSign(quads, metal, blade);
  const fabric = finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: SHOPFRONT.cloth.rough, side: THREE.DoubleSide }), shared, 'awning', {
    family: 'marks', world: 'night', fragment: `${WET}
totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(SHOPFRONT.cloth.through)} * uTurn * uTurn;`,
  });
  return { meshes: [new THREE.Mesh(sheetGeometry(quads), signMaterial(shared, sheet, 'shop-sign')), new THREE.Mesh(cloth.geometry(), fabric)], metal };
}
