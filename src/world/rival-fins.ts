import { clamp, lerp } from '../../sim/math.ts';

export const FINS = { material: 'Undertray' } as const;

export type FinEdge = readonly (readonly [z: number, foot: number])[];

export interface FinCut {
  readonly wide: number;
  readonly along: readonly [front: number, back: number];
  readonly low: number;
  readonly high: readonly [middle: number, outwards: number];
  readonly bend: number;
  readonly keel?: { readonly half: number; readonly foot: number };
  readonly side?: number;
  readonly outside?: { readonly edge: FinEdge; readonly back: number };
}

function edgeAt(edge: FinEdge, z: number): number {
  let [last] = edge;
  if (!last || z > last[0]) return 0;
  for (const next of edge) {
    if (z >= next[0]) return next === last ? next[1] : lerp(last[1], next[1], (last[0] - z) / (last[0] - next[0]));
    last = next;
  }
  return last[1];
}

export function finFloor({ wide, along: [front, back], low, high: [middle, outwards], bend, keel, outside }: FinCut, x: number, z: number): number {
  const aside = Math.abs(x);
  if (aside >= wide) return outside ? edgeAt(outside.edge, z) : 0;
  if (z >= front) return 0;
  const roof = low + (middle + outwards * aside - low) * clamp((front - z) / (front - back), 0, 1) ** bend;
  return keel && aside < keel.half ? Math.min(roof, keel.foot) : roof;
}

export function liftFins(place: Float32Array, cut: FinCut): void {
  const { wide, side = wide, outside } = cut;
  for (let i = 0; i + 2 < place.length; i += 3) {
    const x = place[i] ?? 0, z = place[i + 2] ?? 0, inside = Math.abs(x) < wide, floor = finFloor(cut, x, z), lifted = (place[i + 1] ?? 0) < floor;
    if (lifted) place[i + 1] = floor;
    if (lifted && inside) place[i] = clamp(x, -side, side);
    if (!inside && outside) place[i + 2] = Math.max(z, outside.back);
  }
}
