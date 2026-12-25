import * as THREE from 'three';

export const TOWN_PAINT = {
  washes: [
    { name: 'chalk', colour: [0.735, 0.68, 0.615], hill: 0.085, quay: 0.09, street: 0.22 },
    { name: 'cream', colour: [0.705, 0.6, 0.49], hill: 0.125, quay: 0.12, street: 0.23 },
    { name: 'shell', colour: [0.655, 0.53, 0.455], hill: 0.13, quay: 0.12, street: 0.04 },
    { name: 'rose', colour: [0.615, 0.405, 0.35], hill: 0.15, quay: 0.15, street: 0.21 },
    { name: 'salmon', colour: [0.6, 0.375, 0.3], hill: 0.135, quay: 0.145, street: 0.1 },
    { name: 'terracotta', colour: [0.48, 0.29, 0.225], hill: 0.105, quay: 0.11, street: 0.17 },
    { name: 'brick', colour: [0.34, 0.195, 0.155], hill: 0.03, quay: 0.03, street: 0 },
    { name: 'straw', colour: [0.685, 0.56, 0.395], hill: 0.085, quay: 0.085, street: 0.16 },
    { name: 'ochre', colour: [0.615, 0.44, 0.265], hill: 0.09, quay: 0.09, street: 0.05 },
    { name: 'ash', colour: [0.56, 0.515, 0.465], hill: 0.022, quay: 0.012, street: 0 },
    { name: 'stone', colour: [0.47, 0.42, 0.385], hill: 0.012, quay: 0.008, street: 0 },
    { name: 'sage', colour: [0.435, 0.475, 0.385], hill: 0.005, quay: 0, street: 0 },
    { name: 'gold', colour: [0.71, 0.42, 0.14], hill: 0.005, quay: 0.008, street: 0 },
    { name: 'coral', colour: [0.685, 0.28, 0.18], hill: 0.005, quay: 0.008, street: 0 },
    { name: 'rosso', colour: [0.445, 0.12, 0.08], hill: 0, quay: 0.008, street: 0 },
    { name: 'apricot', colour: [0.735, 0.435, 0.24], hill: 0.014, quay: 0.02, street: 0.03 },
    { name: 'butter', colour: [0.76, 0.59, 0.305], hill: 0.006, quay: 0.01, street: 0 },
  ],
  spread: 13.46,
  golden: 0.6180339887,
  tries: 13,
  near: 21,
  apart: 0.3,
  clash: { same: 1, apart: 0.35 },
  aged: [0.74, 1.06],
  agedBy: 5.9,
  old: 0.08,
  calm: 0.08,
  light: 0.45,
  shutters: { spread: 7.31, near: 21, closest: 3 },
} as const;

export type Spot = readonly [number, number];
export type Quarter = 'hill' | 'quay' | 'street';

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
  const { clash, apart } = TOWN_PAINT;
  if (wash === other) return clash.same;
  return Math.abs((LUMAS[wash] ?? 0) - (LUMAS[other] ?? 0)) > apart ? clash.apart : 0;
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
