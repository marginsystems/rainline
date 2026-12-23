import { clamp, lerp, mod, smoothstep } from '../../../sim/math.ts';
import { between, seededRandom } from '../random.ts';

export const SCRUB_SHEET = {
  size: 512,
  metres: 62,
  plants: 2300,
  seed: 6011,
  wide: { least: 0.42, early: 1.5, late: 3.4, from: 0.1, to: 0.5 },
  small: 1.9,
  beside: [0.22, 0.78],
  lobes: { most: 9, perMetre: 2.4, away: [0.18, 0.66], wide: [0.4, 0.68] },
  tall: 0.86,
  leaf: 0.17,
  ragged: 0.2,
  steepest: 1.6,
  bare: 0.985,
} as const;

export function growScrub(): Uint8Array<ArrayBuffer> {
  const { size, metres, plants, wide, lobes } = SCRUB_SHEET, random = seededRandom(SCRUB_SHEET.seed), cell = metres / size, count = size * size;
  const rank = new Float32Array(count).fill(1), height = new Float32Array(count), tone = new Uint8Array(count).fill(128), grown: { x: number; z: number; wide: number }[] = [];
  const edge = size - 1, leafy = Float32Array.from({ length: count }, () => random());
  for (let k = 0; k < plants; k++) {
    const late = smoothstep(wide.from, wide.to, k / plants), reach = lerp(wide.least, lerp(wide.early, wide.late, late), random() ** SCRUB_SHEET.small), near = random() < lerp(SCRUB_SHEET.beside[0], SCRUB_SHEET.beside[1], late) ? grown[Math.floor(random() * grown.length)] : undefined, way = random() * Math.PI * 2, gap = near ? (near.wide + reach) * between(random, 0.7, 1.15) : 0;
    const x = near ? near.x + Math.cos(way) * gap : random() * metres, z = near ? near.z + Math.sin(way) * gap : random() * metres, shade = Math.round(random() * 255);
    grown.push({ x: mod(x, metres), z: mod(z, metres), wide: reach });
    const heads = [0, 0, (reach * between(random, 0.55, 0.8)) ** 2], more = Math.min(lobes.most, Math.round(2 + reach * lobes.perMetre));
    for (let j = 0; j < more; j++) {
      const turn = random() * Math.PI * 2, away = reach * between(random, ...lobes.away);
      heads.push(Math.cos(turn) * away, Math.sin(turn) * away, (reach * between(random, ...lobes.wide)) ** 2);
    }
    const span = Math.ceil(reach * 1.4 / cell), column = Math.round(x / cell), row = Math.round(z / cell), first = k / plants;
    for (let j = -span; j <= span; j++) for (let i = -span; i <= span; i++) {
      const at = ((row + j) & edge) * size + ((column + i) & edge);
      if (first >= (rank[at] ?? 1)) continue;
      let top = 0, inside = 0;
      for (let h = 0; h < heads.length; h += 3) {
        const dx = i * cell - (heads[h] ?? 0), dz = j * cell - (heads[h + 1] ?? 0), square = heads[h + 2] ?? 1, rest = square - dx * dx - dz * dz;
        if (rest <= 0) continue;
        top = Math.max(top, rest);
        inside = Math.max(inside, rest / square);
      }
      if (inside <= 0) continue;
      const order = first + (1 - Math.sqrt(inside)) ** 2 * SCRUB_SHEET.ragged * (0.4 + 1.2 * (leafy[at] ?? 0));
      if (order >= (rank[at] ?? 1)) continue;
      rank[at] = order;
      height[at] = Math.sqrt(top) * SCRUB_SHEET.tall + ((leafy[(((row + j) & edge) >> 1) * size + (((column + i) & edge) >> 1)] ?? 0) - 0.5) * SCRUB_SHEET.leaf * 2;
      tone[at] = shade;
    }
  }
  const steps = 1024, tally = new Uint32Array(steps + 1), bin = (order: number): number => Math.floor(clamp(order, 0, 0.9999) * steps);
  for (const order of rank) if (order < 1) tally[bin(order)] = (tally[bin(order)] ?? 0) + 1;
  const share = new Float32Array(steps + 1);
  let seen = 0;
  for (let step = 0; step <= steps; step++) {
    share[step] = seen / count;
    seen += tally[step] ?? 0;
  }
  const pixels = new Uint8Array(count * 4), up = (column: number, row: number): number => height[(row & edge) * size + (column & edge)] ?? 0, lean = (rise: number): number => Math.round((clamp(-rise / SCRUB_SHEET.steepest, -1, 1) * 0.5 + 0.5) * 255);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const at = row * size + column, order = rank[at] ?? 1, covered = order < 1;
    pixels.set([
      covered ? lean((up(column + 1, row) - up(column - 1, row)) / (2 * cell)) : 128, covered ? lean((up(column, row + 1) - up(column, row - 1)) / (2 * cell)) : 128,
      Math.round((covered ? (share[bin(order)] ?? 1) * SCRUB_SHEET.bare : 1) * 255), tone[at] ?? 128,
    ], at * 4);
  }
  return pixels;
}
