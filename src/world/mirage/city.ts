import { STATION } from '../../../sim/mirage/course.ts';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { FRONTAGE, raiseFrontage, type StreetPlan } from './frontage.ts';
import { coarseLocator, groundAt, inHeadland, LAND, layeredNoise, overWater, type Bearing } from './ground-plan.ts';
import { Solid } from './solid.ts';
import { raiseTower, type CityPlan, type Site, type TowerKind } from './tower.ts';

export const CITY_PLAN = {
  street: { from: FRONTAGE.from, to: FRONTAGE.to },
  back: { from: 690, to: 1290, every: 34, lateral: [60, 92], width: [17, 26], depth: [16, 24], storeys: [10, 24] },
  towers: 118,
  spread: [[-120, 820, -520, 440], [-760, -330, 60, 520]],
  towerStoreys: [8, 21],
  downtown: { station: 811, ahead: 350, reach: 210, storeys: 21 },
  clear: 62,
  gap: 34,
} as const;

export interface NightCity extends CityPlan {
  readonly street: StreetPlan;
}

function kindOf(random: Random, centre: number, storeys: number): TowerKind {
  const pick = random();
  if (storeys < 11) return pick < 0.62 ? 'block' : pick < 0.86 ? 'slab' : 'grid';
  if (centre > 0.35) return pick < 0.34 ? 'glass' : pick < 0.46 ? 'slant' : pick < 0.74 ? 'deco' : pick < 0.84 ? 'round' : pick < 0.95 ? 'grid' : 'slab';
  return pick < 0.32 ? 'slab' : pick < 0.54 ? 'grid' : pick < 0.72 ? 'deco' : pick < 0.86 ? 'glass' : pick < 0.93 ? 'round' : 'block';
}

export function planCity(track: Track): NightCity {
  const random = seededRandom(4021), plan: CityPlan = { walls: new Solid(), trim: new Solid(), stone: [], metal: [], round: [], beacons: [] };
  const { back, downtown } = CITY_PLAN, beside = (station: number, lateral: number): { x: number; z: number; yaw: number } => {
    const sample = sampleAt(track, Math.round(station));
    return { x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral, yaw: Math.atan2(-sample.nx, -sample.nz) };
  };
  const street = raiseFrontage(track, plan, random), heart = sampleAt(track, downtown.station), heartX = heart.x + heart.tx * downtown.ahead, heartZ = heart.z + heart.tz * downtown.ahead;
  const centre = (x: number, z: number): number => Math.exp(-((x - heartX) ** 2 + (z - heartZ) ** 2) / downtown.reach ** 2);
  const locate = coarseLocator(track), taken: [number, number][] = [], level = (at: Bearing, x: number, z: number): number => groundAt(at, x, z);
  const raise = (site: Omit<Site, 'storeys'>, storeys: number): void => {
    const share = centre(site.x, site.z), tall = Math.floor(storeys + share * downtown.storeys * (0.4 + 0.6 * random()));
    raiseTower(plan, { ...site, storeys: tall }, kindOf(random, share, tall), random);
  };
  for (let station: number = back.from; station < back.to; station += back.every) {
    const spot = beside(station + between(random, -8, 8), between(random, ...back.lateral)), at = locate(spot.x, spot.z);
    taken.push([spot.x, spot.z]);
    raise({ ...spot, base: Math.max(0, Math.min(level(at, spot.x, spot.z), 26)) - 5, width: between(random, ...back.width), depth: between(random, ...back.depth), buried: 6, close: true }, between(random, ...back.storeys));
  }
  for (let attempt = 0, built = 0; attempt < 6000 && built < CITY_PLAN.towers; attempt++) {
    const [fromX, toX, fromZ, toZ] = CITY_PLAN.spread[attempt % 3 === 0 ? 1 : 0] ?? CITY_PLAN.spread[0], x = between(random, fromX, toX), z = between(random, fromZ, toZ), at = locate(x, z);
    if (Math.abs(at.lateral) < CITY_PLAN.clear || at.lateral < 0 || inHeadland(at.station) || overWater(at.station) > 0.02) continue;
    const ground = level(at, x, z);
    if (ground < LAND.seaLevel + 9 || ground > 74 || layeredNoise(x * 0.009, z * 0.009, 2) < 0.42 || taken.some(([a, b]) => Math.hypot(a - x, b - z) < CITY_PLAN.gap)) continue;
    taken.push([x, z]);
    built++;
    raise({ x, z, yaw: Math.atan2(-x, -z) + between(random, -0.35, 0.35), base: ground - 6, width: between(random, 15, 25), depth: between(random, 14, 22), buried: 7.5, close: false }, between(random, ...CITY_PLAN.towerStoreys) * (1.15 - ground / 160));
  }
  return { ...plan, street };
}

export const streetSpan = [STATION.plateFrom - 22, STATION.funnelFrom + 40] as const;
