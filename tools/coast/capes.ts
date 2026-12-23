import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { gradientNoise, ridged, rolling } from '../../src/world/mirage/field-noise.ts';
import { LAND } from '../../src/world/mirage/ground-plan.ts';

export type Crest = readonly [x: number, z: number, height: number];

export const CAPES = {
  crests: [
    [[1010, 330, 236], [955, 405, 252], [905, 468, 286], [872, 512, 262], [848, 546, 206], [812, 582, 192], [790, 602, 142], [752, 630, 122], [728, 648, 76], [694, 672, 56], [664, 692, 26], [638, 708, -4]],
    [[-1030, 440, 200], [-992, 520, 258], [-962, 578, 304], [-936, 624, 317], [-910, 664, 301], [-888, 702, 246], [-862, 740, 226], [-844, 766, 160], [-816, 792, 142], [-798, 808, 92], [-768, 830, 62], [-740, 848, 44], [-714, 866, 24], [-694, 882, -4]],
    [[-706, 392, 130], [-668, 490, 142], [-644, 556, 118], [-628, 604, 84], [-614, 640, 66], [-600, 676, 28], [-588, 702, -4]],
    [[-590, 440, 92], [-556, 494, 96], [-530, 536, 82], [-512, 566, 58], [-500, 590, 47], [-486, 618, 25], [-474, 644, 9], [-466, 662, -4]],
  ],
  skirt: [[-446, 360, 52], [-470, 402, 58], [-488, 444, 66], [-506, 474, 79], [-524, 506, 88]],
  above: 1.4,
  flank: { round: 8, slope: 0.86, vary: 0.9, along: 82, down: 420, from: [0, 110], warp: 26, warpMetres: 190 },
  crag: { height: 10, metres: 62 },
  join: 22,
  inland: { rise: 440, power: 0.86, sway: 46, swayMetres: 170 },
  cliff: { least: 5, most: 27, metres: 150, rough: 5, roughMetres: 27, foot: 10, curve: 0.62 },
} as const;

const softMax = (a: number, b: number, blend: number): number => {
  const share = clamp(0.5 + 0.5 * (a - b) / blend, 0, 1);
  return lerp(b, a, share) + blend * share * (1 - share);
};

export interface Coastline {
  crest(x: number, z: number): number;
  skirt(x: number, z: number): number;
  washed(x: number, z: number, top: number, share?: number, floor?: number): number;
  height(x: number, z: number, land: number, inland: number): number;
}

interface Foot { near: number; top: number; along: number; across: number }

export function footOn(line: readonly Crest[], x: number, z: number): Foot {
  const foot: Foot = { near: Infinity, top: LAND.seabed, along: 0, across: 0 };
  let gone = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    if (!a || !b) continue;
    const dx = b[0] - a[0], dz = b[1] - a[1], long = Math.hypot(dx, dz), t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (long * long), 0, 1), near = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (near < foot.near) Object.assign(foot, { near, top: lerp(a[2], b[2], smoothstep(0, 1, t)), along: gone + long * t, across: ((x - a[0]) * dz - (z - a[1]) * dx) / long });
    gone += long;
  }
  return foot;
}

export function openCoast(): Coastline {
  const spurs = rolling(gradientNoise(211), 3), bend = rolling(gradientNoise(223), 2), crags = rolling(gradientNoise(227), 3), cliffs = rolling(gradientNoise(229), 3), { flank, crag, cliff } = CAPES;
  const swung = (x: number, z: number): readonly [number, number] => [x + bend(x / flank.warpMetres, z / flank.warpMetres) * flank.warp, z + bend(x / flank.warpMetres + 7, z / flank.warpMetres - 5) * flank.warp];
  const fall = ({ along, across, near }: Foot, which: number): number => flank.slope * (1 + spurs(along / flank.along + which * 40, Math.sign(across) * (4 + near / flank.down)) * Math.abs(across) / Math.max(near, 1) * flank.vary * smoothstep(...flank.from, near));
  const crest = (x: number, z: number): number => {
    const [wx, wz] = swung(x, z);
    let height: number = LAND.seabed;
    CAPES.crests.forEach((line, which) => {
      const foot = footOn(line, wx, wz);
      height = Math.max(height, foot.top - (Math.hypot(foot.near, flank.round) - flank.round) * fall(foot, which));
    });
    return height + crags(x / crag.metres, z / crag.metres) * crag.height * smoothstep(0, 60, height);
  };
  const skirt = (x: number, z: number): number => {
    const foot = footOn(CAPES.skirt, ...swung(x, z));
    return foot.across < 0 ? foot.top - foot.across * CAPES.above : foot.top - (Math.hypot(foot.across, flank.round) - flank.round) * fall(foot, CAPES.crests.length) + crags(x / crag.metres, z / crag.metres) * crag.height * smoothstep(0, 40, foot.across);
  };
  const washed = (x: number, z: number, top: number, share = 1, floor: number = LAND.seabed): number => {
    const edge = LAND.seaLevel + (lerp(cliff.least, cliff.most, clamp(0.5 + cliffs(x / cliff.metres + 30, z / cliff.metres) * 1.3, 0, 1)) + cliffs(x / cliff.roughMetres, z / cliff.roughMetres - 40) * cliff.rough) * share;
    return top >= edge ? top : lerp(floor, edge, clamp((top - edge + cliff.foot) / cliff.foot, 0, 1) ** cliff.curve);
  };
  return {
    crest,
    skirt,
    washed,
    height(x, z, land, inland) {
      const { rise, power, sway, swayMetres } = CAPES.inland, share = smoothstep(0, rise, inland + cliffs(x / swayMetres, z / swayMetres) * sway) ** power;
      return washed(x, z, softMax(lerp(LAND.seaLevel, land, share), crest(x, z), CAPES.join));
    },
  };
}
