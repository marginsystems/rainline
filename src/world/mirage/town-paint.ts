import * as THREE from 'three';

export const TOWN_PAINT = {
  washes: [
    { name: 'chalk', colour: [0.75, 0.695, 0.665], share: 0.1 },
    { name: 'cream', colour: [0.735, 0.59, 0.51], share: 0.15 },
    { name: 'shell', colour: [0.695, 0.505, 0.475], share: 0.17 },
    { name: 'rose', colour: [0.645, 0.39, 0.385], share: 0.19 },
    { name: 'salmon', colour: [0.62, 0.365, 0.33], share: 0.13 },
    { name: 'terracotta', colour: [0.485, 0.27, 0.232], share: 0.05 },
    { name: 'brick', colour: [0.31, 0.172, 0.146], share: 0.01 },
    { name: 'straw', colour: [0.69, 0.545, 0.43], share: 0.05 },
    { name: 'ochre', colour: [0.615, 0.415, 0.285], share: 0.055 },
    { name: 'ash', colour: [0.55, 0.515, 0.49], share: 0.02 },
    { name: 'stone', colour: [0.47, 0.42, 0.385], share: 0.02 },
    { name: 'sage', colour: [0.42, 0.475, 0.405], share: 0.045 },
    { name: 'sea', colour: [0.37, 0.41, 0.43], share: 0.01 },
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
  light: 0.45,
  shutters: { spread: 7.31, near: 21, closest: 3 },
} as const;

export type Spot = readonly [number, number];

const lumaOf = ([r, g, b]: readonly [number, number, number]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const LUMAS = TOWN_PAINT.washes.map(({ colour }) => lumaOf(colour));

export function washAt(pick: number): number {
  const total = TOWN_PAINT.washes.reduce((sum, { share }) => sum + share, 0);
  let left = (pick % 1) * total;
  for (const [at, { share }] of TOWN_PAINT.washes.entries()) {
    left -= share;
    if (left < 0) return at;
  }
  return 0;
}

export function clashOf(wash: number, other: number): number {
  const { clash, alike } = TOWN_PAINT;
  if (wash === other) return clash.same;
  return Math.abs((LUMAS[wash] ?? 0) - (LUMAS[other] ?? 0)) < alike ? clash.alike : 0;
}

export function washHouses(places: readonly Spot[], seeds: readonly number[], pale: readonly boolean[] = []): number[] {
  const { spread, golden, tries, near, light } = TOWN_PAINT, picked: number[] = [];
  places.forEach(([x, z], row) => {
    const beside = picked.filter((_, other) => {
      const place = places[other];
      return place !== undefined && Math.hypot(place[0] - x, place[1] - z) < near;
    });
    let best = 0, least = Infinity;
    for (let k = 0; k < tries && least > 0; k++) {
      const wash = washAt((seeds[row] ?? 0) * spread + k * golden), clash = beside.reduce((sum, other) => sum + clashOf(wash, other), 0);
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
  const { washes, aged, agedBy, old } = TOWN_PAINT, { colour } = washes[wash] ?? washes[0], worn = aged[0] + (aged[1] - aged[0]) * ((seed * agedBy) % 1);
  const [red, green, blue] = colour, made = new THREE.Color().setRGB(red, green, blue).lerp(before, old).multiplyScalar(worn);
  return made.setRGB(Math.min(1, made.r), Math.min(1, made.g), Math.min(1, made.b));
}
