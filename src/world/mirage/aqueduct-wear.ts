import { clamp, smoothstep } from '../../../sim/math.ts';
import type { Kit } from './kit.ts';

export type Ring = readonly [x: number, y: number, radius: number];
export type Break = readonly [y: number, x: number];

export const RUIN_WEAR = {
  pieces: [['near', 1], ['far', 0]],
  slice: 2000,
  sway: { metres: 6.5, most: 0.06 },
  worn: { metres: 2.4, most: 0.035 },
  crumble: { metres: 1.5, reach: 1.7, top: [24.2, 25.8], x: [0.16, -0.06], y: [0.14, -0.07], z: [-0.07, -0.07] },
  breaks: {
    lower: [[8, 19.7], [9.4, 20.7], [10.6, 21.3], [12.2, 20.5], [13.6, 19], [15.2, 17.9], [17, 16.5], [18.75, 15.3], [19.4, 14.7]],
    upper: [[19.3, 16.3], [20.1, 15.3], [20.62, 14.6], [20.7, 11.6], [21.2, 10.6], [22, 10.4], [22.8, 9.7], [23.6, 8.8], [24.1, 7.3], [24.4, 3.4], [25, 1.5], [25.6, -0.9], [26, -3.4]],
    pillar: [[2, 35], [3.5, 34.2], [5.2, 33.5], [7, 32.9], [8.4, 32.3], [9.2, 31.4], [9.5, 30]],
  },
  deck: 19.35,
  beyond: 26,
  rings: [[0.2, 3.6, 13.4], [-26.2, 7.6, 5], [25.2, 5.6, 5.6], [-17.4, 11.3, 1.25]],
  small: { first: -72.6, every: 5.6, y: 21.15, radius: 1.85, from: 20.15 },
  ring: { near: 0.32, skin: 0.06, held: 0.7, wave: 0.04, turns: 9, bend: 1.9, drift: 2.3 },
  seam: 0.9,
  clear: { low: -1, car: 4.7, tall: 8, near: 12.93, wall: 12.45, within: 20 },
  swell: { side: 0.83, lift: 1.21, deep: 0.9, back: 0.71, bend: [1.3, 1.1], turn: [1.7, 2.3] },
} as const satisfies { readonly rings: readonly Ring[]; readonly breaks: Readonly<Record<string, readonly Break[]>>; readonly [key: string]: unknown };

function swell(x: number, y: number, z: number, turn: number): number {
  const { side, lift, deep, back, bend, turn: turns } = RUIN_WEAR.swell;
  return (Math.sin(x + turn * turns[0] + bend[0] * Math.sin(y * side + turn)) + Math.sin(y * lift + z * deep + turn * turns[1] + bend[1] * Math.sin(x * back + turn))) / 2;
}

export function ringNear(x: number, y: number): Ring | undefined {
  const { rings, small, ring } = RUIN_WEAR, near = ([middle, spring, radius]: Ring): boolean => y > spring && Math.abs(Math.hypot(x - middle, y - spring) - radius) < ring.near;
  if (y < small.from) return rings.find(near);
  const round: Ring = [small.first + Math.round((x - small.first) / small.every) * small.every, small.y, small.radius];
  return near(round) ? round : undefined;
}

function edgeAt(line: readonly Break[], y: number): number {
  let [lowY, lowX] = line[0] ?? [0, 0];
  for (const [nextY, nextX] of line) {
    if (nextY > y) return lowX + (nextX - lowX) * clamp((y - lowY) / Math.max(nextY - lowY, Number.EPSILON), 0, 1);
    [lowY, lowX] = [nextY, nextX];
  }
  return lowX;
}

export function broken(x: number, y: number): number {
  const { breaks, crumble, beyond, deck } = RUIN_WEAR, line = x > beyond ? breaks.pillar : y > deck ? breaks.upper : breaks.lower;
  return Math.max(clamp(1 - (edgeAt(line, y) - x) / crumble.reach, 0, 1), smoothstep(...crumble.top, y));
}

export function wear(places: Float32Array, crumbling = 1): void {
  const { sway, worn, crumble, ring, clear, seam } = RUIN_WEAR, slow = Math.PI * 2 / sway.metres, quick = Math.PI * 2 / worn.metres, rough = Math.PI * 2 / crumble.metres;
  for (let i = 0; i < places.length; i += 3) {
    const wasX = places[i] ?? 0, wasY = places[i + 1] ?? 0, z = places[i + 2] ?? 0, round = ringNear(wasX, wasY), loose = broken(wasX, wasY) * crumbling;
    let x = wasX, y = wasY;
    if (round) {
      const [middle, spring, radius] = round, away = Math.hypot(x - middle, y - spring), angle = Math.atan2(y - spring, x - middle), out = away - radius;
      const moved = (ring.wave * Math.sin(angle * ring.turns + ring.bend * Math.sin(angle * ring.drift + z)) - clamp(out, -ring.skin, ring.skin) * ring.held) * (1 - smoothstep(ring.skin, ring.near, Math.abs(out))) / away;
      x += (x - middle) * moved;
      y += (y - spring) * moved;
    }
    const a = x * slow, b = y * slow, c = z * slow, d = x * quick, e = y * quick, f = z * quick;
    let alongX = sway.most * swell(a, b, c, 0) + worn.most * swell(d, e, f, 1), alongY = sway.most * swell(b, c, a, 2) + worn.most * swell(e, f, d, 3), alongZ = sway.most * swell(c, a, b, 4) + worn.most * swell(f, d, e, 5);
    if (loose > 0) {
      const g = x * rough, h = y * rough, k = z * rough;
      alongX += loose * (crumble.x[0] * swell(g, h, k, 6) + crumble.x[1]);
      alongY += loose * (crumble.y[0] * swell(h, k, g, 7) + crumble.y[1]);
      alongZ += loose * (crumble.z[0] * swell(k, g, h, 8) + crumble.z[1]);
    }
    x += alongX;
    if (Math.abs(wasX) < clear.within && wasY > clear.low && wasY < clear.tall) x = Math.sign(x) * Math.max(Math.abs(x), wasY < clear.car ? clear.near : clear.wall);
    places[i] = x;
    places[i + 1] = y + alongY;
    places[i + 2] = z + alongZ * smoothstep(0, seam, z);
  }
}

const breath = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve); });

export async function wearKit(kit: Kit, rest: () => Promise<void> = breath): Promise<void> {
  const step = RUIN_WEAR.slice * 3;
  for (const [name, crumbling] of RUIN_WEAR.pieces) for (const { geometry } of kit.get(name) ?? []) {
    const places = geometry.getAttribute('position'), { array } = places;
    if (!(array instanceof Float32Array)) throw new Error(`The stones of ${name} came packed`);
    for (let from = 0; from < array.length; from += step) {
      wear(array.subarray(from, from + step), crumbling);
      await rest();
    }
    places.needsUpdate = true;
    geometry.computeBoundingSphere();
  }
}
