import { between, type Random } from '../random.ts';
import { FACADE, LANES } from './facade.ts';
import { STYLES, styleIndex, type StyleName } from './facade-styles.ts';
import type { Part } from './parts.ts';
import { cellsAcross, footprint, type Quad, type Solid, type Triple } from './solid.ts';

export type TowerKind = 'glass' | 'slant' | 'deco' | 'slab' | 'grid' | 'round' | 'block';

export interface CityPlan {
  readonly walls: Solid;
  readonly trim: Solid;
  readonly stone: Part[];
  readonly metal: Part[];
  readonly round: Part[];
  readonly beacons: Triple[];
}

export interface Site {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly base: number;
  readonly width: number;
  readonly depth: number;
  readonly storeys: number;
  readonly buried: number;
  readonly close: boolean;
}

export const TOWER = {
  farCell: [14, 11],
  paints: {
    stone: [[0.78, 0.7, 0.58], [0.7, 0.66, 0.6], [0.84, 0.76, 0.62], [0.6, 0.56, 0.5]],
    render: [[0.76, 0.62, 0.46], [0.8, 0.72, 0.6], [0.64, 0.46, 0.36], [0.72, 0.7, 0.66], [0.7, 0.56, 0.38]],
    concrete: [[0.5, 0.49, 0.47], [0.42, 0.4, 0.38], [0.56, 0.54, 0.5]],
    panel: [[0.12, 0.125, 0.13], [0.2, 0.2, 0.2], [0.16, 0.14, 0.12]],
  },
  steel: [0.16, 0.165, 0.17],
  pale: [0.5, 0.49, 0.46],
  roof: [0.2, 0.195, 0.19],
  rust: [0.24, 0.15, 0.1],
  coping: 0.55,
  mast: [8, 17],
  beaconFrom: 66,
  crownGlow: 0.5,
} as const;

export interface Stand {
  readonly at: (across: number, forward: number) => readonly [number, number];
  readonly part: (across: number, forward: number, y: number, size: Triple, colour: Triple, extra?: Partial<Pick<Part, 'glow' | 'near' | 'courses' | 'louvre' | 'unit' | 'pitch' | 'lean' | 'yaw'>>) => Part;
}

export function standAt(x: number, z: number, yaw: number): Stand {
  const cos = Math.cos(yaw), sin = Math.sin(yaw), at = (across: number, forward: number): readonly [number, number] => [x + across * cos + forward * sin, z - across * sin + forward * cos];
  return {
    at,
    part: (across, forward, y, size, colour, extra = {}) => {
      const [px, pz] = at(across, forward);
      return { x: px, y, z: pz, size, colour, ...extra, yaw: yaw + (extra.yaw ?? 0) };
    },
  };
}

export function choose<T>(random: Random, list: readonly [T, ...T[]] | readonly T[], fallback: T): T {
  return list[Math.floor(random() * list.length)] ?? fallback;
}

export interface Mass {
  readonly outline: readonly (readonly [number, number])[];
  readonly low: number;
  readonly high: number | ((corner: number) => number);
  readonly seed: number;
  readonly style: StyleName;
  readonly sides?: StyleName;
  readonly colour: Triple;
  readonly cell?: readonly [number, number];
  readonly near?: boolean;
  readonly flooded?: boolean;
  readonly buried?: number;
}

export function raiseMass(solid: Solid, mass: Mass): void {
  const { outline, low, seed, colour } = mass, cell = mass.cell ?? TOWER.farCell, topOf = (corner: number): number => typeof mass.high === 'number' ? mass.high : mass.high(corner % outline.length);
  outline.forEach((from, i) => {
    const to = outline[(i + 1) % outline.length] ?? from, wide = Math.hypot(to[0] - from[0], to[1] - from[1]), name = i % 2 === 1 && mass.sides ? mass.sides : mass.style, { bay } = STYLES[name];
    const bays = Math.max(1, Math.round(wide / bay)), first = i * LANES * bay, tag: Quad = [seed, styleIndex(name), mass.flooded ? FACADE.flood.tag : mass.near ? FACADE.nearTag : 0, mass.buried ?? 0];
    const a = topOf(i) - low, b = topOf(i + 1) - low, columns = cellsAcross(wide, cell[0]), rows = cellsAcross(Math.max(a, b), cell[1]);
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const left = column / columns, right = (column + 1) / columns, corner = (share: number, up: number): { readonly spot: Triple; readonly uv: readonly [number, number] } => {
        const y = (a + (b - a) * share) * up;
        return { spot: [from[0] + (to[0] - from[0]) * share, low + y, from[1] + (to[1] - from[1]) * share], uv: [first + bays * bay * share, y] };
      };
      const corners = [corner(left, row / rows), corner(left, (row + 1) / rows), corner(right, (row + 1) / rows), corner(right, row / rows)];
      solid.face(corners.map(({ spot }) => spot), corners.map(({ uv }) => uv), { tag, colour });
    }
  });
  solid.face(outline.map(([x, z], i): Triple => [x, topOf(i), z]).reverse(), outline.map(([x, z]): [number, number] => [x, z]).reverse(), { tag: [seed, 0, 0, 0], colour: TOWER.roof });
}

function parapet(plan: CityPlan, stand: Stand, width: number, depth: number, top: number, colour: Triple, high: number = TOWER.coping): void {
  const thick = 0.36;
  for (const side of [-1, 1]) {
    plan.stone.push(stand.part(0, side * (depth / 2 - thick / 2 + 0.12), top + high / 2, [width + 0.24, high, thick], colour), stand.part(side * (width / 2 - thick / 2 + 0.12), 0, top + high / 2, [thick, high, depth - thick], colour));
  }
}

export function roofPlant(plan: CityPlan, stand: Stand, width: number, depth: number, top: number, random: Random): void {
  const high = between(random, 2.4, 3.6), across = between(random, -0.16, 0.16) * width, back = between(random, -0.16, 0.06) * depth;
  plan.stone.push(stand.part(across, back, top + high / 2, [width * between(random, 0.26, 0.42), high, depth * between(random, 0.26, 0.4)], TOWER.pale));
  for (let i = 0; i < 3; i++) {
    const size = between(random, 1.2, 2.3);
    plan.metal.push(stand.part(between(random, -0.36, 0.36) * width, between(random, -0.36, 0.36) * depth, top + size * 0.42, [size, size * 0.84, size * 1.2], TOWER.steel));
  }
  if (random() < 0.45) {
    const wide = between(random, 1.7, 2.5), left = between(random, -0.3, 0.3) * width, ahead = between(random, -0.3, 0.3) * depth;
    plan.round.push(stand.part(left, ahead, top + 2.6 + wide * 0.55, [wide, wide * 1.1, wide], TOWER.rust), stand.part(left, ahead, top + 2.75 + wide * 1.1, [wide * 1.04, 0.22, wide * 1.04], TOWER.steel));
    for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) plan.metal.push(stand.part(left + a * wide * 0.34, ahead + b * wide * 0.34, top + 1.3, [0.12, 2.6, 0.12], TOWER.steel));
  }
}

function mast(plan: CityPlan, stand: Stand, top: number, random: Random): void {
  const tall = between(random, ...TOWER.mast), [x, z] = stand.at(0, 0);
  plan.round.push(stand.part(0, 0, top + tall * 0.3, [0.52, tall * 0.6, 0.52], TOWER.steel), stand.part(0, 0, top + tall * 0.8, [0.26, tall * 0.4, 0.26], TOWER.steel));
  plan.beacons.push([x, top + tall + 0.2, z]);
}

const snap = (metres: number, bay: number): number => Math.max(2, Math.round(metres / bay)) * bay;

function deco(plan: CityPlan, site: Site, random: Random, brick: boolean): number {
  const stand = standAt(site.x, site.z, site.yaw), style: StyleName = brick ? 'brick' : 'deco', { bay, storey } = STYLES[style], colour = choose(random, TOWER.paints.stone, TOWER.paints.stone[0]), seed = random();
  let low = site.base, width = snap(site.width, bay * 2), depth = snap(site.depth, bay * 2);
  const parts = site.storeys > 14 ? [0.52, 0.22, 0.15, 0.11] : [0.66, 0.34];
  parts.forEach((share, tier) => {
    const count = Math.max(2, Math.round(site.storeys * share)), top = low + count * storey, last = tier === parts.length - 1, rib = (tier === 0 ? 0.62 : 0.52);
    raiseMass(plan.walls, { outline: footprint(site.x, site.z, site.yaw, width, depth), low, high: top, seed, style, colour, buried: tier === 0 ? site.buried : 0 });
    const rise = last ? 2.6 : 1.5, glow = tier > 0 && site.storeys > 17 ? TOWER.crownGlow * (last ? 1 : 0.35) : 0;
    for (const side of [-1, 1]) {
      for (let across = -width / 2; across <= width / 2 + 0.01; across += bay * 2) plan.stone.push(stand.part(across, side * (depth / 2 + rib * 0.3), (low + top + rise) / 2, [rib, top - low + rise, rib], colour, { glow: glow * 0.5 }));
      for (let ahead = -depth / 2 + bay * 2; ahead < depth / 2 - 0.01; ahead += bay * 2) plan.stone.push(stand.part(side * (width / 2 + rib * 0.3), ahead, (low + top + rise) / 2, [rib, top - low + rise, rib], colour, { glow: glow * 0.5 }));
    }
    parapet(plan, stand, width, depth, top, colour, 0.9);
    low = top;
    width = Math.max(bay * 2, width - bay * (width > bay * 5 ? 2 : 0) - (tier > 0 ? bay * 2 : 0));
    depth = Math.max(bay * 2, depth - bay * (depth > bay * 5 ? 2 : 0) - (tier > 0 ? bay * 2 : 0));
  });
  const lantern = Math.min(width, depth) * 0.6;
  plan.stone.push(stand.part(0, 0, low + 2, [lantern, 4, lantern], colour, { glow: site.storeys > 17 ? TOWER.crownGlow : 0 }), stand.part(0, 0, low + 5, [lantern * 0.62, 2.4, lantern * 0.62], colour, { glow: site.storeys > 17 ? TOWER.crownGlow * 0.6 : 0 }));
  return low + 6;
}

function glass(plan: CityPlan, site: Site, random: Random, slanted: boolean): number {
  const stand = standAt(site.x, site.z, site.yaw), style: StyleName = random() < 0.62 ? 'curtain' : 'ribbon', { bay, storey } = STYLES[style], colour = choose(random, TOWER.paints.panel, TOWER.paints.panel[0]), seed = random();
  const width = snap(site.width, bay * 2), depth = snap(site.depth, bay * 2), top = site.base + site.storeys * storey, corner = !slanted && random() < 0.4 ? bay * 2 : 0, rise = slanted ? between(random, 9, 17) : 0;
  const podium = site.base + site.buried + storey * 3;
  raiseMass(plan.walls, { outline: footprint(site.x, site.z, site.yaw, width + 5, depth + 5), low: site.base, high: podium, seed: seed * 0.7, style: 'grid', colour: TOWER.paints.concrete[0], buried: site.buried });
  raiseMass(plan.walls, { outline: footprint(site.x, site.z, site.yaw, width, depth, corner), low: podium, high: slanted ? (at) => top + (at === 0 || at === 3 ? rise : 0) : top, seed, style, colour });
  const every = bay * (style === 'curtain' ? 2 : 4), fin = style === 'curtain' ? 0.62 : 0.4;
  for (const side of [-1, 1]) {
    for (let across = -width / 2 + corner + every / 2; across < width / 2 - corner; across += every) plan.metal.push(stand.part(across, side * (depth / 2 + fin / 2), (podium + top + 1.4) / 2, [0.16, top - podium + 1.4, fin], TOWER.steel));
    for (let ahead = -depth / 2 + corner + every / 2; ahead < depth / 2 - corner; ahead += every) plan.metal.push(stand.part(side * (width / 2 + fin / 2), ahead, (podium + top) / 2, [fin, top - podium, 0.16], TOWER.steel));
  }
  if (slanted) return top + rise;
  const screen = between(random, 4.5, 8), rows = 7, wide = width - corner * 1.4, long = depth - corner * 1.4;
  for (let row = 0; row < rows; row++) for (const side of [-1, 1]) {
    const y = top + 0.6 + row * screen / rows;
    plan.metal.push(stand.part(0, side * (long / 2 - 0.2), y, [wide, screen / rows * 0.5, 0.22], TOWER.pale), stand.part(side * (wide / 2 - 0.2), 0, y, [0.22, screen / rows * 0.5, long], TOWER.pale));
  }
  plan.stone.push(stand.part(0, 0, top + screen * 0.42, [wide * 0.62, screen * 0.84, long * 0.6], TOWER.roof));
  return top + screen;
}

function slab(plan: CityPlan, site: Site, random: Random): number {
  const stand = standAt(site.x, site.z, site.yaw), { bay, storey } = STYLES.homes, colour = choose(random, TOWER.paints.render, TOWER.paints.render[0]), seed = random(), width = snap(site.width * 1.25, bay), depth = snap(site.depth * 0.72, STYLES.party.bay), top = site.base + site.storeys * storey, reach = 1.5;
  raiseMass(plan.walls, { outline: footprint(site.x, site.z, site.yaw, width, depth), low: site.base, high: top, seed, style: 'homes', sides: 'party', colour, buried: site.buried });
  const solid = random() < 0.5, pale: Triple = [colour[0] * 1.05, colour[1] * 1.05, colour[2] * 1.05];
  for (let floor = 1; floor < site.storeys; floor++) for (const side of [-1, 1]) {
    const y = site.base + floor * storey;
    if (y < site.base + site.buried) continue;
    plan.stone.push(stand.part(0, side * (depth / 2 + reach / 2), y, [width, 0.24, reach], pale));
    if (solid) plan.stone.push(stand.part(0, side * (depth / 2 + reach - 0.06), y + 0.52, [width, 0.86, 0.12], floor % 2 === 0 ? pale : colour));
    else plan.metal.push(stand.part(0, side * (depth / 2 + reach - 0.05), y + 1.02, [width, 0.08, 0.08], TOWER.steel));
  }
  for (const side of [-1, 1]) for (let across = -width / 2; across <= width / 2 + 0.01; across += bay * (site.close ? 1 : 2)) plan.stone.push(stand.part(across, side * (depth / 2 + reach / 2), (site.base + top) / 2, [0.2, top - site.base, reach], pale));
  parapet(plan, stand, width, depth, top, colour);
  roofPlant(plan, stand, width, depth, top, random);
  return top + 3;
}

function grid(plan: CityPlan, site: Site, random: Random): number {
  const stand = standAt(site.x, site.z, site.yaw), { bay, storey } = STYLES.grid, colour = choose(random, TOWER.paints.concrete, TOWER.paints.concrete[0]), seed = random(), width = snap(site.width, bay), depth = snap(site.depth, bay), top = site.base + site.storeys * storey, out = 0.55, crown = random() < 0.6 ? storey * 1.5 : 1;
  raiseMass(plan.walls, { outline: footprint(site.x, site.z, site.yaw, width, depth), low: site.base, high: top, seed, style: 'grid', colour, buried: site.buried });
  const tall = top + crown - site.base;
  for (const side of [-1, 1]) {
    for (let across = -width / 2; across <= width / 2 + 0.01; across += bay) plan.stone.push(stand.part(across, side * (depth / 2 + out / 2), site.base + tall / 2, [0.7, tall, out], colour));
    for (let ahead = -depth / 2 + bay; ahead < depth / 2 - 0.01; ahead += bay) plan.stone.push(stand.part(side * (width / 2 + out / 2), ahead, site.base + tall / 2, [out, tall, 0.7], colour));
    plan.stone.push(stand.part(0, side * (depth / 2 + out / 2), top + crown, [width + 1.2, 0.8, out], colour), stand.part(side * (width / 2 + out / 2), 0, top + crown, [out, 0.8, depth + 1.2], colour));
    if (site.close) for (let floor = 1; floor < site.storeys; floor++) plan.stone.push(stand.part(0, side * (depth / 2 + out * 0.4), site.base + floor * storey, [width, 0.5, out * 0.8], colour));
  }
  roofPlant(plan, stand, width * 0.8, depth * 0.8, top, random);
  return top + crown;
}

const RING = 16;
const ringOf = (x: number, z: number, radius: number): [number, number][] => Array.from({ length: RING }, (_, i): [number, number] => [x + Math.cos(-i / RING * Math.PI * 2) * radius, z + Math.sin(-i / RING * Math.PI * 2) * radius]).reverse();

function roundTower(plan: CityPlan, site: Site, random: Random): number {
  const stand = standAt(site.x, site.z, site.yaw), { storey } = STYLES.ribbon, colour = choose(random, TOWER.paints.stone, TOWER.paints.stone[0]), seed = random(), radius = Math.min(site.width, site.depth) * 0.56, top = site.base + site.storeys * storey;
  raiseMass(plan.walls, { outline: ringOf(site.x, site.z, radius), low: site.base, high: top, seed, style: 'ribbon', colour, buried: site.buried });
  for (let floor = 1; floor <= site.storeys; floor++) {
    const y = site.base + floor * storey;
    if (y > site.base + site.buried) plan.trim.prism(ringOf(site.x, site.z, radius + (floor === site.storeys ? 1.2 : 0.75)), y - 0.18, y + (floor === site.storeys ? 0.9 : 0.16), { colour, tag: [0, 0, FACADE.plainTag, 0] });
  }
  plan.round.push(stand.part(0, 0, top + 3, [radius * 1.1, 5, radius * 1.1], TOWER.pale), stand.part(0, 0, top + 5.8, [radius * 1.35, 0.5, radius * 1.35], TOWER.steel));
  return top + 6;
}

function block(plan: CityPlan, site: Site, random: Random): number {
  const stand = standAt(site.x, site.z, site.yaw), style: StyleName = random() < 0.4 ? 'brick' : 'stone', { bay, storey } = STYLES[style], colour = choose(random, TOWER.paints.render, TOWER.paints.render[0]), seed = random();
  let low = site.base, width = snap(site.width, bay), depth = snap(site.depth, bay), left = site.storeys;
  while (left > 0) {
    const count = left > 7 ? Math.ceil(left * 0.72) : left, top = low + count * storey;
    raiseMass(plan.walls, { outline: footprint(site.x, site.z, site.yaw, width, depth), low, high: top, seed, style, colour, buried: left === site.storeys ? site.buried : 0 });
    parapet(plan, stand, width, depth, top, colour, 0.8);
    plan.stone.push(stand.part(0, depth / 2 + 0.2, top - 0.2, [width + 0.9, 0.42, 0.7], colour), stand.part(0, -depth / 2 - 0.2, top - 0.2, [width + 0.9, 0.42, 0.7], colour));
    low = top;
    left -= count;
    width -= bay * 2;
    depth -= bay * 2;
    if (width < bay * 2 || depth < bay * 2) break;
  }
  roofPlant(plan, stand, width + bay, depth + bay, low, random);
  return low + 3;
}

export function raiseTower(plan: CityPlan, site: Site, kind: TowerKind, random: Random): void {
  const top = kind === 'glass' || kind === 'slant' ? glass(plan, site, random, kind === 'slant') : kind === 'deco' ? deco(plan, site, random, random() < 0.25) : kind === 'slab' ? slab(plan, site, random) : kind === 'grid' ? grid(plan, site, random) : kind === 'round' ? roundTower(plan, site, random) : block(plan, site, random);
  if (top > TOWER.beaconFrom && kind !== 'slant' && kind !== 'round') mast(plan, standAt(site.x, site.z, site.yaw), top - 0.4, random);
}
