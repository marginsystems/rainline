import { HOUSE_ROW, PLANT_ROW, POLE_ROW, ROCK_ROW, type Dress } from './dress.ts';

export const STATION_GROUND = {
  x: 82,
  y: 39.7,
  z: -113,
  radius: 19.5,
  lobe: { west: -39.5, east: -6, north: -24, south: -4 },
  foot: 13,
  spare: 1.2,
  houseSpare: 9,
  bury: 120,
  dish: { reach: 31.5, low: 10.8 },
} as const;

type Row = Readonly<Record<'x' | 'y' | 'z', number>>;

export function onTerrace(x: number, z: number, spare = 0): boolean {
  const { radius, lobe } = STATION_GROUND, east = x - STATION_GROUND.x, south = z - STATION_GROUND.z;
  return Math.hypot(east, south) < radius + spare || (east > lobe.west - spare && east < lobe.east + spare && south > lobe.north - spare && south < lobe.south + spare);
}

export function inStation(x: number, y: number, z: number, crown: number, tall: number): boolean {
  const { spare, dish } = STATION_GROUND;
  return onTerrace(x, z, Math.max(spare, crown)) || (y + tall > STATION_GROUND.y + dish.low && Math.hypot(x - STATION_GROUND.x, z - STATION_GROUND.z) - crown < dish.reach);
}

function sunk(rows: Float32Array, row: Row, spare: number): Float32Array {
  const moved = rows.slice(), wide = Object.keys(row).length;
  for (let at = 0; at < moved.length; at += wide) if (onTerrace(moved[at + row.x] ?? 0, moved[at + row.z] ?? 0, spare)) moved[at + row.y] = (moved[at + row.y] ?? 0) - STATION_GROUND.bury;
  return moved;
}

export function clearedForStation(dress: Dress): Dress {
  const { spare, houseSpare } = STATION_GROUND;
  return { note: dress.note, rocks: sunk(dress.rocks, ROCK_ROW, spare), plants: sunk(dress.plants, PLANT_ROW, spare), houses: sunk(dress.houses, HOUSE_ROW, houseSpare), poles: sunk(dress.poles, POLE_ROW, spare) };
}
