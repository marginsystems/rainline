import * as THREE from 'three';

export const TOWN_PAINT = {
  washes: [
    { name: 'chalk', colour: [0.75, 0.705, 0.665], hill: 0.115, quay: 0.05 },
    { name: 'cream', colour: [0.713, 0.609, 0.517], hill: 0.13, quay: 0.07 },
    { name: 'shell', colour: [0.643, 0.518, 0.498], hill: 0.08, quay: 0.03 },
    { name: 'rose', colour: [0.589, 0.405, 0.401], hill: 0.07, quay: 0.06 },
    { name: 'salmon', colour: [0.559, 0.381, 0.356], hill: 0.07, quay: 0.04 },
    { name: 'terracotta', colour: [0.427, 0.285, 0.26], hill: 0.088, quay: 0.02 },
    { name: 'brick', colour: [0.288, 0.177, 0.157], hill: 0.02, quay: 0.01 },
    { name: 'straw', colour: [0.677, 0.567, 0.422], hill: 0.1, quay: 0.02 },
    { name: 'ochre', colour: [0.593, 0.434, 0.283], hill: 0.108, quay: 0.02 },
    { name: 'ash', colour: [0.55, 0.515, 0.49], hill: 0.04, quay: 0 },
    { name: 'stone', colour: [0.47, 0.42, 0.385], hill: 0.02, quay: 0 },
    { name: 'sage', colour: [0.42, 0.475, 0.405], hill: 0.035, quay: 0 },
    { name: 'sea', colour: [0.37, 0.41, 0.43], hill: 0.01, quay: 0 },
    { name: 'gold', colour: [0.73, 0.4, 0.105], hill: 0.026, quay: 0.15 },
    { name: 'coral', colour: [0.72, 0.245, 0.16], hill: 0.018, quay: 0.13 },
    { name: 'rosso', colour: [0.44, 0.085, 0.052], hill: 0.016, quay: 0.12 },
    { name: 'apricot', colour: [0.77, 0.41, 0.2], hill: 0.03, quay: 0.1 },
    { name: 'butter', colour: [0.8, 0.6, 0.27], hill: 0.014, quay: 0.09 },
    { name: 'pistachio', colour: [0.36, 0.46, 0.265], hill: 0.006, quay: 0.05 },
    { name: 'azure', colour: [0.265, 0.4, 0.48], hill: 0.004, quay: 0.04 },
  ],
  spread: 13.46,
  golden: 0.6180339887,
  tries: 13,
  near: 21,
  alike: 0.05,
  clash: { same: 1, alike: 0.4 },
  aged: [0.74, 1.06],
  agedBy: 5.9,
  old: 0.08,
  calm: 0.12,
  light: 0.45,
  shutters: { spread: 7.31, near: 21, closest: 3 },
} as const;

export type Spot = readonly [number, number];
export type Quarter = 'hill' | 'quay';

const lumaOf = ([r, g, b]: readonly [number, number, number]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const LUMAS = TOWN_PAINT.washes.map(({ colour }) => lumaOf(colour));

export function washAt(pick: number, quarter: Quarter = 'hill'): number {
  const total = TOWN_PAINT.washes.reduce((sum, wash) => sum + wash[quarter], 0);
  let left = (pick % 1) * total;
  for (const [at, wash] of TOWN_PAINT.washes.entries()) {
    left -= wash[quarter];
    if (left < 0) return at;
  }
  return 0;
}

export function clashOf(wash: number, other: number): number {
  const { clash, alike } = TOWN_PAINT;
  if (wash === other) return clash.same;
  return Math.abs((LUMAS[wash] ?? 0) - (LUMAS[other] ?? 0)) < alike ? clash.alike : 0;
}

export function washHouses(places: readonly Spot[], seeds: readonly number[], pale: readonly boolean[] = [], quarters: readonly Quarter[] = []): number[] {
  const { spread, golden, tries, near, light } = TOWN_PAINT, picked: number[] = [];
  places.forEach(([x, z], row) => {
    const beside = picked.filter((_, other) => {
      const place = places[other];
      return place !== undefined && Math.hypot(place[0] - x, place[1] - z) < near;
    });
    let best = 0, least = Infinity;
    for (let k = 0; k < tries && least > 0; k++) {
      const wash = washAt((seeds[row] ?? 0) * spread + k * golden, quarters[row]), clash = beside.reduce((sum, other) => sum + clashOf(wash, other), 0);
      if (clash >= least || (pale[row] && (LUMAS[wash] ?? 0) < light)) continue;
      best = wash;
      least = clash;
    }
    picked.push(best);
  });
  return picked;
}

export function shutterHues(places: readonly Spot[], seeds: readonly number[], hues: number): number[] {
  const { spread, near, closest } = TOWN_PAINT.shutters, picked: number[] = [];
  places.forEach(([x, z], row) => {
    const first = Math.floor((((seeds[row] ?? 0) * spread) % 1) * hues), worn = new Array<number>(hues).fill(0);
    picked.forEach((hue, other) => {
      const place = places[other], away = place ? Math.hypot(place[0] - x, place[1] - z) : near;
      if (away < near) worn[hue] = (worn[hue] ?? 0) + 1 / Math.max(closest, away);
    });
    let best = first;
    for (let k = 1; k < hues; k++) if ((worn[(first + k) % hues] ?? 0) < (worn[best] ?? 0)) best = (first + k) % hues;
    picked.push(best);
  });
  return picked;
}

export function washed(wash: number, before: THREE.Color, seed: number): THREE.Color {
  const { washes, aged, agedBy, old, calm } = TOWN_PAINT, { colour } = washes[wash] ?? washes[0], worn = aged[0] + (aged[1] - aged[0]) * ((seed * agedBy) % 1);
  const [red, green, blue] = colour, grey = lumaOf(colour), made = new THREE.Color().setRGB(red, green, blue).lerp(new THREE.Color().setRGB(grey, grey, grey), calm).lerp(before, old).multiplyScalar(worn);
  return made.setRGB(Math.min(1, made.r), Math.min(1, made.g), Math.min(1, made.b));
}
