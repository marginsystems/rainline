import { seededRandom } from '../random.ts';

const PERIOD = 256;
const DIAGONAL = Math.SQRT1_2;
const LATTICE = [1, 0, -1, 0, 0, 1, 0, -1, DIAGONAL, DIAGONAL, -DIAGONAL, DIAGONAL, DIAGONAL, -DIAGONAL, -DIAGONAL, -DIAGONAL] as const;

export type Field = (x: number, z: number) => number;

export function gradientNoise(seed: number): Field {
  const random = seededRandom(seed), order = Uint8Array.from({ length: PERIOD }, (_, i) => i);
  for (let i = PERIOD - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1)), held = order[i] ?? 0;
    order[i] = order[j] ?? 0;
    order[j] = held;
  }
  const corner = (ix: number, iz: number, fx: number, fz: number): number => {
    const way = ((order[((order[ix & 255] ?? 0) + iz) & 255] ?? 0) & 7) * 2;
    return (LATTICE[way] ?? 0) * fx + (LATTICE[way + 1] ?? 0) * fz;
  };
  return (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const low = corner(ix, iz, fx, fz) * (1 - u) + corner(ix + 1, iz, fx - 1, fz) * u;
    const high = corner(ix, iz + 1, fx, fz - 1) * (1 - u) + corner(ix + 1, iz + 1, fx - 1, fz - 1) * u;
    return (low * (1 - v) + high * v) * Math.SQRT2;
  };
}

export function rolling(noise: Field, octaves: number, gain = 0.5, lacunarity = 2.03): Field {
  return (x, z) => {
    let sum = 0, weight = 1, total = 0;
    for (let i = 0; i < octaves; i++) {
      sum += noise(x + i * 19.7, z - i * 11.3) * weight;
      total += weight;
      weight *= gain;
      x *= lacunarity;
      z *= lacunarity;
    }
    return sum / total;
  };
}

export function ridged(noise: Field, octaves: number, gain = 0.52, lacunarity = 2.07): Field {
  return (x, z) => {
    let sum = 0, weight = 1, total = 0, carry = 1;
    for (let i = 0; i < octaves; i++) {
      const crest = 1 - Math.abs(noise(x + i * 31.1, z + i * 7.9)), sharp = crest * crest * carry;
      sum += sharp * weight;
      total += weight;
      carry = Math.min(1, Math.max(0, sharp * 1.7));
      weight *= gain;
      x *= lacunarity;
      z *= lacunarity;
    }
    return sum / total;
  };
}
