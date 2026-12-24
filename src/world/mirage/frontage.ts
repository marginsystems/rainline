import { sampleAt, type Track } from '../../../sim/track.ts';
import { between, type Random } from '../random.ts';
import { FACADE } from './facade.ts';
import { STYLES, type StyleName } from './facade-styles.ts';
import { SHOPS, type ShopSign } from './shop-list.ts';
import { footprint, type Triple } from './solid.ts';
import { choose, raiseMass, roofPlant, standAt, TOWER, type CityPlan, type Stand } from './tower.ts';
import { bankTop } from './wall.ts';

export const FRONTAGE = {
  from: 700, to: 1290,
  bankUntil: 931,
  shopsFrom: 940,
  lateral: 21,
  step: [0, 0.75],
  width: [13.5, 23],
  depth: [13, 17],
  storeys: [3, 8],
  alley: { chance: 0.16, width: 3.2 },
  cell: [4, 3],
  shopStorey: FACADE.shopHeight + 0.35,
  setBack: 0.42,
  pilaster: 0.62,
  fascia: { low: 3.36, high: 4.32 },
  sign: { height: 0.7, share: 0.82, out: 0.05 },
  awning: { top: 3.42, drop: 0.82, reach: 1.45, valance: 0.24, stripe: 0.42 },
  blade: { width: 0.62, height: 3.9, low: 5.5, chance: 0.42 },
  balcony: { reach: 0.95, slab: 0.17, rail: 1.02, every: 0.24 },
  shutter: [0.5, 0.06],
  shopGrid: [3, 2],
  shopSeed: [0.03, 0.94],
  odds: { solid: 0.35, shutters: 0.8, cooler: 0.13, attic: 0.45 },
  pale: 1.12,
  flooded: { at: [1033, 1111, 1193], glow: 0.42 },
  deco: { every: 2, inset: 0.32, above: 0.8 },
  palette: {
    shutters: [[0.06, 0.11, 0.085], [0.13, 0.085, 0.055], [0.2, 0.21, 0.2], [0.09, 0.12, 0.14]],
    plinth: [[0.34, 0.32, 0.29], [0.24, 0.22, 0.2], [0.42, 0.38, 0.32], [0.18, 0.18, 0.18]],
    iron: [0.045, 0.047, 0.05],
    unit: [0.55, 0.54, 0.5],
    pipe: [0.26, 0.2, 0.15],
  },
} as const;

export interface ShopFront {
  readonly shop: ShopSign;
  readonly index: number;
  readonly stand: Stand;
  readonly yaw: number;
  readonly across: number;
  readonly front: number;
  readonly width: number;
  readonly open: boolean;
}

export interface Blade {
  readonly index: number;
  readonly open: boolean;
  readonly stand: Stand;
  readonly yaw: number;
  readonly across: number;
  readonly front: number;
  readonly low: number;
}

export interface StreetPlan {
  readonly shops: ShopFront[];
  readonly blades: Blade[];
}

export const shopShut = (seed: number): boolean => (seed * 13.7) % 1 < 0.13;

interface Plot {
  readonly stand: Stand;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly width: number;
  readonly depth: number;
  readonly base: number;
  readonly shops: boolean;
  readonly flooded: boolean;
}

export function plotBetween(track: Track, from: number, to: number, lateral: number, depth: number): Omit<Plot, 'base' | 'shops' | 'flooded'> {
  const [a, b] = [from, to].map((station): readonly [number, number] => {
    const sample = sampleAt(track, Math.round(station)), along = station - Math.round(station);
    return [sample.x + sample.nx * lateral + sample.tx * along, sample.z + sample.nz * lateral + sample.tz * along];
  });
  const middle = sampleAt(track, Math.round((from + to) / 2));
  if (!a || !b) throw new Error('A plot needs two corners');
  const wide = Math.hypot(b[0] - a[0], b[1] - a[1]), side = [(b[1] - a[1]) / wide, -(b[0] - a[0]) / wide] as const, sign = side[0] * middle.nx + side[1] * middle.nz > 0 ? -1 : 1;
  const forward = [side[0] * sign, side[1] * sign] as const, yaw = Math.atan2(forward[0], forward[1]), x = (a[0] + b[0]) / 2 - forward[0] * depth / 2, z = (a[1] + b[1]) / 2 - forward[1] * depth / 2;
  return { stand: standAt(x, z, yaw), x, z, yaw, width: wide, depth };
}

function balcony(plan: CityPlan, plot: Plot, across: number, y: number, wide: number, solid: boolean, colour: Triple): void {
  const { reach, slab, rail, every } = FRONTAGE.balcony, front = plot.depth / 2, { stand } = plot, { iron } = FRONTAGE.palette;
  plan.stone.push(stand.part(across, front + reach / 2, y, [wide, slab, reach], colour, { near: true }));
  for (const side of [-1, 1]) plan.stone.push(stand.part(across + side * wide * 0.36, front + reach * 0.32, y - 0.24, [0.14, 0.32, reach * 0.6], colour, { near: true }));
  if (solid) {
    plan.stone.push(stand.part(across, front + reach - 0.05, y + 0.52, [wide, 0.86, 0.1], colour, { near: true }));
    for (const side of [-1, 1]) plan.stone.push(stand.part(across + side * (wide / 2 - 0.05), front + reach / 2, y + 0.52, [0.1, 0.86, reach], colour, { near: true }));
    return;
  }
  for (const high of [0.14, rail]) {
    plan.metal.push(stand.part(across, front + reach - 0.04, y + high, [wide, 0.05, 0.05], iron, { near: true }));
    for (const side of [-1, 1]) plan.metal.push(stand.part(across + side * (wide / 2 - 0.03), front + reach / 2, y + high, [0.05, 0.05, reach], iron, { near: true }));
  }
  const bars = Math.round(wide / every);
  for (let k = 0; k <= bars; k++) plan.metal.push(stand.part(across + (k / bars - 0.5) * (wide - 0.06), front + reach - 0.04, y + rail / 2, [0.024, rail, 0.024], iron, { near: true }));
}

function shopRow(plan: CityPlan, street: StreetPlan, plot: Plot, next: { value: number }, random: Random): void {
  const { fascia, setBack, pilaster, palette, shopStorey } = FRONTAGE, { stand, width, depth, base } = plot, front = depth / 2, face = front - setBack, bays = Math.max(2, Math.round(width / FACADE.shopBay)), wide = width / bays, stone = choose(random, palette.plinth, palette.plinth[0]);
  for (let bay = 0; bay < bays; bay++) {
    const across = -width / 2 + (bay + 0.5) * wide, seed = FRONTAGE.shopSeed[0] + random() * FRONTAGE.shopSeed[1], shut = shopShut(seed), index = next.value % SHOPS.length, shop = SHOPS[index];
    next.value++;
    if (!shop) continue;
    const corner = (share: number, y: number): { readonly spot: Triple; readonly uv: readonly [number, number] } => {
      const [x, z] = stand.at(across + wide * (0.5 - share), face);
      return { spot: [x, base + y, z], uv: [(bay * 2 + share) * FACADE.shopBay, y] };
    };
    const [columns, rows] = FRONTAGE.shopGrid;
    for (let column = 0; column < columns; column++) for (let row = 0; row < rows; row++) {
      const corners = [corner(column / columns, row / rows * FACADE.shopHeight), corner(column / columns, (row + 1) / rows * FACADE.shopHeight), corner((column + 1) / columns, (row + 1) / rows * FACADE.shopHeight), corner((column + 1) / columns, row / rows * FACADE.shopHeight)];
      plan.walls.face(corners.map(({ spot }) => spot), corners.map(({ uv }) => uv), { tag: [seed, FACADE.shopStyle + index, shut ? FACADE.nearTag : FACADE.shopHeight, 0], colour: stone });
    }
    street.shops.push({ shop, index, stand, yaw: plot.yaw, across, front, width: wide, open: !shut });
  }
  for (let bay = 0; bay <= bays; bay++) {
    const across = -width / 2 + bay * wide + (bay === 0 ? pilaster / 2 : bay === bays ? -pilaster / 2 : 0);
    plan.stone.push(stand.part(across, front - setBack / 2, base + fascia.low / 2, [pilaster, fascia.low, setBack], stone, { near: true }), stand.part(across, front - setBack / 2 + 0.06, base + 0.3, [pilaster + 0.12, 0.6, setBack + 0.12], stone, { near: true }));
  }
  plan.stone.push(stand.part(0, front - setBack / 2, base + (fascia.low + fascia.high) / 2, [width, fascia.high - fascia.low, setBack], stone, { near: true }), stand.part(0, front + 0.06, base + shopStorey - 0.2, [width, 0.3, 0.62], stone, { near: true }));
  for (const side of [-1, 1]) plan.stone.push(stand.part(side * (width / 2 - 0.15), 0, base + shopStorey / 2, [0.3, shopStorey, depth - 0.1], stone, { near: true }));
}

export const floodAt = (climbs: number): number => Math.exp(-Math.max(climbs, 0) / FACADE.flood.fall);

function upper(plan: CityPlan, street: StreetPlan, plot: Plot, storeys: number, random: Random): void {
  const style = choose<StyleName>(random, ['stone', 'stone', 'brick', 'stone', 'homes', 'deco'], 'stone'), { bay, storey, sill, head, jamb } = STYLES[style], { palette, shutter, odds, deco } = FRONTAGE, { stand, width, depth } = plot, seed = random();
  const paints: readonly Triple[] = style === 'deco' || style === 'brick' ? TOWER.paints.stone : TOWER.paints.render, colour = choose<Triple>(random, paints, TOWER.paints.render[0]), low = plot.base + (plot.shops ? FRONTAGE.shopStorey : 0), top = low + storeys * storey, front = depth / 2, bays = Math.max(1, Math.round(width / bay)), wide = width / bays, dark = choose(random, palette.shutters, palette.shutters[0]);
  raiseMass(plan.walls, { outline: footprint(plot.x, plot.z, plot.yaw, width, depth), low, high: top, seed, style, sides: 'party', colour, cell: FRONTAGE.cell, near: true, flooded: plot.flooded });
  const first = plan.stone.length, near = { near: true }, solid = random() < odds.solid, rhythm = Math.floor(random() * 3), shuttered = style === 'stone' && random() < odds.shutters, pale: Triple = [Math.min(1, colour[0] * FRONTAGE.pale), Math.min(1, colour[1] * FRONTAGE.pale), Math.min(1, colour[2] * FRONTAGE.pale)];
  for (let floor = 0; floor < storeys; floor++) for (let k = 0; k < bays; k++) {
    const across = -width / 2 + (k + 0.5) * wide, foot = low + floor * storey, opening = wide * (1 - jamb * 2);
    const balconied = style === 'homes' ? k % 2 === 0 : style !== 'deco' && (rhythm === 0 ? k % 3 === 1 : rhythm === 1 ? floor === 1 || floor === storeys - 1 : (k + floor) % 4 === 0);
    if (balconied && floor > 0) balcony(plan, plot, across + (style === 'homes' ? wide / 2 : 0), foot + (style === 'homes' ? 0.02 : 0.06), style === 'homes' && k < bays - 1 ? wide * 1.86 : opening + 0.9, solid || style === 'homes' && rhythm > 0, style === 'homes' ? pale : colour);
    if (style === 'stone' || style === 'brick') {
      if (!balconied) plan.stone.push(stand.part(across, front + 0.07, foot + sill * storey - 0.06, [opening + 0.34, 0.12, 0.26], pale, near));
      plan.stone.push(stand.part(across, front + 0.05, foot + head * storey + 0.11, [opening + 0.3, 0.2, 0.18], pale, near));
    }
    if (shuttered) for (const side of [-1, 1]) {
      const tall = (head - sill) * storey, half = shutter[0] * (0.94 + 0.1 * random());
      plan.stone.push(stand.part(across + side * (opening / 2 + half / 2 + 0.02), front + shutter[1], foot + (sill + head) / 2 * storey, [half, tall, shutter[1]], dark, { near: true, louvre: true }));
    }
    if (!balconied && style !== 'deco' && random() < odds.cooler) plan.metal.push(stand.part(across + 0.1, front + 0.28, foot + sill * storey - 0.62, [0.84, 0.62, 0.36], palette.unit, { near: true, unit: true }));
  }
  for (let floor = 0; floor < storeys; floor++) if (floor === 1 || style === 'deco') plan.stone.push(stand.part(0, front + 0.06, low + floor * storey - 0.02, [width, 0.2, 0.22], pale, near));
  if (style === 'deco') for (let k = 0; k <= bays; k += deco.every) plan.stone.push(stand.part(-width / 2 + Math.min(Math.max(k * wide, deco.inset), width - deco.inset), front + 0.18, (low + top) / 2 + deco.above, [0.6, top - low + deco.above * 2, 0.44], colour, near));
  plan.stone.push(stand.part(0, front + 0.24, top - 0.16, [width + 0.1, 0.3, 0.7], pale, near), stand.part(0, front + 0.12, top - 0.46, [width, 0.3, 0.36], pale, near), stand.part(0, front - 0.14, top + 0.48, [width, 0.96, 0.3], colour, near));
  for (const side of [-1, 1]) plan.stone.push(stand.part(side * (width / 2 - 0.15), 0, top + 0.48, [0.3, 0.96, depth], colour, near));
  plan.round.push(stand.part(width / 2 - 0.26, front + 0.09, (low + top) / 2, [0.13, top - low, 0.13], palette.pipe, near));
  if (plot.flooded) for (let k = first; k < plan.stone.length; k++) {
    const part = plan.stone[k];
    if (part) plan.stone[k] = { ...part, glow: FRONTAGE.flooded.glow * floodAt(part.y - low) };
  }
  roofPlant(plan, stand, width, depth, top, random);
  if (random() < odds.attic) raiseMass(plan.walls, { outline: footprint(...stand.at(0, -depth * 0.16), plot.yaw, width * 0.62, depth * 0.5), low: top, high: top + STYLES.homes.storey, seed: seed * 0.6, style: 'homes', sides: 'party', colour, near: true });
  if (plot.shops && random() < FRONTAGE.blade.chance) {
    const row = street.shops.filter((shop) => shop.stand === stand), shop = row[Math.floor(random() * row.length)], side = random() < 0.5 ? -1 : 1;
    if (shop) street.blades.push({ index: shop.index, open: shop.open, stand, yaw: plot.yaw, across: side * (width / 2 - 0.9), front, low: plot.base + FRONTAGE.blade.low });
  }
}

export function raiseFrontage(track: Track, plan: CityPlan, random: Random): StreetPlan {
  const street: StreetPlan = { shops: [], blades: [] }, next = { value: 0 }, { from, to, bankUntil, shopsFrom, alley } = FRONTAGE;
  let station: number = from;
  while (station < to - 8) {
    const banked = station < bankUntil;
    if (!banked && station < shopsFrom) station = shopsFrom;
    const long = between(random, ...FRONTAGE.width), until = banked ? Math.min(station + long, bankUntil + 1) : Math.min(station + long, to);
    if (until - station > 7) {
      const lateral = FRONTAGE.lateral + between(random, ...FRONTAGE.step) + (banked ? 1 : 0), plot: Plot = { ...plotBetween(track, station, until, lateral, between(random, ...FRONTAGE.depth)), base: banked ? bankTop((station + until) / 2) - 0.6 : 0.16, shops: !banked, flooded: FRONTAGE.flooded.at.some((at) => at > station && at < until) };
      if (plot.shops) shopRow(plan, street, plot, next, random);
      upper(plan, street, plot, Math.floor(between(random, ...FRONTAGE.storeys)), random);
    }
    station = until + (random() < alley.chance ? alley.width : 0);
  }
  return street;
}

