import { seededRandom } from '../../src/world/random.ts';

export interface Erosion {
  readonly drops: number;
  readonly life: number;
  readonly inertia: number;
  readonly capacity: number;
  readonly least: number;
  readonly take: number;
  readonly settle: number;
  readonly dry: number;
  readonly pull: number;
  readonly radius: number;
  readonly seed: number;
}

export interface Worn {
  readonly wear: Float32Array;
  readonly silt: Float32Array;
}

export function erode(heights: Float32Array, size: number, held: Uint8Array, plan: Erosion): Worn {
  const random = seededRandom(plan.seed), wear = new Float32Array(heights.length), silt = new Float32Array(heights.length);
  const reach: number[] = [], weights: number[] = [];
  let total = 0;
  for (let dz = -plan.radius; dz <= plan.radius; dz++) for (let dx = -plan.radius; dx <= plan.radius; dx++) {
    const weight = 1 - Math.hypot(dx, dz) / (plan.radius + 0.5);
    if (weight <= 0) continue;
    reach.push(dz * size + dx);
    weights.push(weight);
    total += weight;
  }
  const at = (i: number): number => heights[i] ?? 0, margin = plan.radius + 2;
  for (let drop = 0; drop < plan.drops; drop++) {
    let x = margin + random() * (size - margin * 2 - 1), z = margin + random() * (size - margin * 2 - 1), wayX = 0, wayZ = 0, speed = 1, water = 1, load = 0;
    for (let step = 0; step < plan.life; step++) {
      const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, i = iz * size + ix;
      if (held[i]) break;
      const a = at(i), b = at(i + 1), c = at(i + size), d = at(i + size + 1);
      const slopeX = (b - a) * (1 - fz) + (d - c) * fz, slopeZ = (c - a) * (1 - fx) + (d - b) * fx;
      wayX = wayX * plan.inertia - slopeX * (1 - plan.inertia);
      wayZ = wayZ * plan.inertia - slopeZ * (1 - plan.inertia);
      const length = Math.hypot(wayX, wayZ);
      if (length < 1e-6) break;
      wayX /= length;
      wayZ /= length;
      x += wayX;
      z += wayZ;
      if (x < margin || z < margin || x >= size - margin - 1 || z >= size - margin - 1) break;
      const jx = Math.floor(x), jz = Math.floor(z), gx = x - jx, gz = z - jz, j = jz * size + jx;
      const before = (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
      const after = (at(j) * (1 - gx) + at(j + 1) * gx) * (1 - gz) + (at(j + size) * (1 - gx) + at(j + size + 1) * gx) * gz;
      const fall = after - before, capacity = Math.max(-fall, plan.least) * speed * water * plan.capacity;
      if (load > capacity || fall > 0) {
        const left = fall > 0 ? Math.min(fall, load) : (load - capacity) * plan.settle;
        load -= left;
        for (const [k, share] of [[i, (1 - fx) * (1 - fz)], [i + 1, fx * (1 - fz)], [i + size, (1 - fx) * fz], [i + size + 1, fx * fz]] as const) {
          heights[k] = at(k) + left * share;
          silt[k] = (silt[k] ?? 0) + left * share;
        }
      } else {
        const taken = Math.min((capacity - load) * plan.take, -fall);
        for (let n = 0; n < reach.length; n++) {
          const k = i + (reach[n] ?? 0), share = taken * (weights[n] ?? 0) / total;
          if (held[k]) continue;
          heights[k] = at(k) - share;
          wear[k] = (wear[k] ?? 0) + share;
        }
        load += taken;
      }
      speed = Math.sqrt(Math.max(0, speed * speed - fall * plan.pull));
      water *= 1 - plan.dry;
    }
  }
  return { wear, silt };
}

export function relax(heights: Float32Array, size: number, held: Uint8Array, talus: number, rounds: number): void {
  for (let round = 0; round < rounds; round++) for (let z = 1; z < size - 1; z++) for (let x = 1; x < size - 1; x++) {
    const i = z * size + x, here = heights[i] ?? 0;
    if (held[i]) continue;
    let lowest = 0, drop = talus;
    for (const step of [1, -1, size, -size]) {
      const fall = here - (heights[i + step] ?? 0);
      if (fall > drop) {
        drop = fall;
        lowest = step;
      }
    }
    if (lowest === 0 || held[i + lowest]) continue;
    const moved = (drop - talus) * 0.4;
    heights[i] = here - moved;
    heights[i + lowest] = (heights[i + lowest] ?? 0) + moved;
  }
}
