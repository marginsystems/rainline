import { STATION } from '../../../sim/mirage/course.ts';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { FACADE } from './facade.ts';
import { coarseLocator, groundAt, inHeadland, LAND, layeredNoise, overWater, type Bearing } from './ground-plan.ts';
import { footprint, Solid, type Quad, type Triple } from './solid.ts';

export const CITY_PLAN = {
  nearCell: [3.5, 2.2],
  farCell: [14, 9],
  street: { from: 704, to: 1290, every: 23.5, setback: [28.5, 32.5], width: [16, 22], depth: [14, 19], storeys: [4, 11] },
  back: { from: 690, to: 1290, every: 34, lateral: [58, 92], width: [17, 26], depth: [16, 24], storeys: [12, 27] },
  towers: 118,
  spread: [[-120, 820, -520, 440], [-760, -330, 60, 520]],
  towerStoreys: [9, 30],
  clear: 62,
  gap: 34,
  shop: 4.6,
  balcony: 1.35,
  paints: [[0.78, 0.74, 0.68], [0.62, 0.62, 0.62], [0.86, 0.78, 0.66], [0.5, 0.47, 0.45], [0.9, 0.88, 0.84], [0.66, 0.54, 0.44]],
  metal: [0.2, 0.21, 0.22],
  roof: [0.34, 0.33, 0.32],
  mastMetres: [7, 16],
} as const;

export interface CityPlan {
  readonly walls: Solid;
  readonly trim: Solid;
  readonly beacons: Triple[];
}

interface Site {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly base: number;
  readonly width: number;
  readonly depth: number;
  readonly storeys: number;
  readonly near: boolean;
  readonly buried: number;
}

function raise(plan: CityPlan, site: Site, random: Random): void {
  const { walls, trim } = plan, seed = random(), style = Math.floor(random() * 3), storey = FACADE.storey, shop = site.near ? CITY_PLAN.shop : 0;
  const colour = CITY_PLAN.paints[Math.floor(random() * CITY_PLAN.paints.length)] ?? CITY_PLAN.paints[0];
  const tag = (top: number, buried = 0): Quad => [seed, style, top, buried];
  const cos = Math.cos(site.yaw), sin = Math.sin(site.yaw), front = (forward: number, across: number): readonly [number, number] => [site.x + across * cos + forward * sin, site.z - across * sin + forward * cos];
  const height = shop + site.storeys * storey, inset = site.near ? 1.1 : 0, corner = style === 2 && !site.near ? 3.4 : 0;
  let low = site.base, width = site.width, depth = site.depth;
  if (site.near) {
    walls.prism(footprint(site.x, site.z, site.yaw, width, depth), low, low + shop, { tag: tag(shop), colour });
    const [x, z] = front(depth / 2 + 0.7, 0);
    trim.box({ x, z, y: low + shop + 0.12, yaw: site.yaw, size: [width, 0.24, 1.6], colour: CITY_PLAN.metal });
    low += shop;
  }
  width -= inset * 2;
  depth -= inset * 2;
  const tiers = site.storeys > 15 ? 3 : site.storeys > 9 ? 2 : 1;
  for (let tier = 0, left = site.storeys; tier < tiers && left > 0; tier++) {
    const count = tier === tiers - 1 ? left : Math.max(3, Math.round(left * between(random, 0.5, 0.74))), top = low + count * storey;
    walls.prism(footprint(site.x, site.z, site.yaw, width, depth, corner), low, top, { tag: tag(0, tier === 0 ? site.buried : 0), colour, cell: site.near ? CITY_PLAN.nearCell : CITY_PLAN.farCell });
    trim.prism(footprint(site.x, site.z, site.yaw, width + 0.5, depth + 0.5, corner), top, top + 0.7, { colour: CITY_PLAN.roof });
    if (site.near || (style !== 1 && random() < 0.6)) for (let floor = 1; floor < count; floor++) {
      const y = low + floor * storey, reach = style === 1 ? 0.35 : CITY_PLAN.balcony, sides: readonly number[] = site.near ? [1] : [1, -1];
      for (const side of sides) {
        const [x, z] = front(side * (depth / 2 + reach / 2), 0);
        trim.box({ x, z, y, yaw: site.yaw, size: [width * (style === 0 ? 0.86 : 1), 0.2, reach], colour: [colour[0] * 0.92, colour[1] * 0.92, colour[2] * 0.92] });
        if (style === 1 || !site.near) continue;
        const [railX, railZ] = front(side * (depth / 2 + reach - 0.05), 0);
        trim.box({ x: railX, z: railZ, y: y + 1.05, yaw: site.yaw, size: [width * (style === 0 ? 0.86 : 1), 0.06, 0.06], colour: CITY_PLAN.metal });
        for (let post = 0; post <= 10; post++) {
          const [px, pz] = front(side * (depth / 2 + reach - 0.05), (post / 10 - 0.5) * width * (style === 0 ? 0.86 : 1));
          trim.box({ x: px, z: pz, y: y + 0.55, yaw: site.yaw, size: [0.05, 1, 0.05], colour: CITY_PLAN.metal });
        }
      }
    }
    low = top;
    left -= count;
    width *= between(random, 0.66, 0.86);
    depth *= between(random, 0.7, 0.9);
  }
  const top = low + 0.7, [plantX, plantZ] = front(between(random, -0.2, 0.1) * depth, between(random, -0.2, 0.2) * width);
  trim.box({ x: plantX, z: plantZ, y: top + 1.3, yaw: site.yaw, size: [width * 0.42, 2.6, depth * 0.4], colour: CITY_PLAN.roof });
  if (height + site.base > 74) {
    const mast = between(random, ...CITY_PLAN.mastMetres);
    trim.box({ x: plantX, z: plantZ, y: top + 2.6 + mast / 2, yaw: site.yaw, size: [0.35, mast, 0.35], colour: CITY_PLAN.metal });
    plan.beacons.push([plantX, top + 2.8 + mast, plantZ]);
  }
}

export function planCity(track: Track): CityPlan {
  const random = seededRandom(4021), plan: CityPlan = { walls: new Solid(), trim: new Solid(), beacons: [] };
  const { street, back } = CITY_PLAN, beside = (station: number, lateral: number): { x: number; z: number; yaw: number } => {
    const sample = sampleAt(track, Math.round(station));
    return { x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral, yaw: Math.atan2(-sample.nx, -sample.nz) };
  };
  for (let station: number = street.from; station < street.to; station += street.every) {
    raise(plan, { ...beside(station, between(random, ...street.setback)), base: 0, width: between(random, ...street.width), depth: between(random, ...street.depth), storeys: Math.floor(between(random, ...street.storeys)), near: true, buried: 0 }, random);
  }
  const locate = coarseLocator(track), taken: [number, number][] = [], level = (at: Bearing, x: number, z: number): number => groundAt(at, x, z);
  for (let station: number = back.from; station < back.to; station += back.every) {
    const spot = beside(station + between(random, -8, 8), between(random, ...back.lateral)), at = locate(spot.x, spot.z);
    taken.push([spot.x, spot.z]);
    raise(plan, { ...spot, base: Math.max(0, Math.min(level(at, spot.x, spot.z), 26)) - 5, width: between(random, ...back.width), depth: between(random, ...back.depth), storeys: Math.floor(between(random, ...back.storeys)), near: false, buried: 6 }, random);
  }
  for (let attempt = 0, built = 0; attempt < 6000 && built < CITY_PLAN.towers; attempt++) {
    const [fromX, toX, fromZ, toZ] = CITY_PLAN.spread[attempt % 3 === 0 ? 1 : 0] ?? CITY_PLAN.spread[0], x = between(random, fromX, toX), z = between(random, fromZ, toZ), at = locate(x, z);
    if (Math.abs(at.lateral) < CITY_PLAN.clear || at.lateral < 0 || inHeadland(at.station) || overWater(at.station) > 0.02) continue;
    const ground = level(at, x, z);
    if (ground < LAND.seaLevel + 9 || ground > 74 || layeredNoise(x * 0.009, z * 0.009, 2) < 0.42 || taken.some(([a, b]) => Math.hypot(a - x, b - z) < CITY_PLAN.gap)) continue;
    taken.push([x, z]);
    built++;
    const storeys = Math.floor(between(random, ...CITY_PLAN.towerStoreys) * (1.15 - ground / 160));
    raise(plan, { x, z, yaw: Math.atan2(-x, -z) + between(random, -0.35, 0.35), base: ground - 6, width: between(random, 15, 25), depth: between(random, 14, 22), storeys, near: false, buried: 7.5 }, random);
  }
  return plan;
}

export const streetSpan = [STATION.plateFrom - 22, STATION.funnelFrom + 40] as const;
