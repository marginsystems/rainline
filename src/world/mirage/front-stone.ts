import type * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { coursesOf, dealt, Masonry, mirrored, OPEN_SKY, patchOf, slice, STONE_SHEET, type Four, type Pair, type Patch } from './masonry.ts';
import { mouthMatrix, type Mouth } from './mouth.ts';
import type { Triple } from './solid.ts';
import { TUNNEL } from './tunnel.ts';

export const FRONT = {
  seed: 19,
  face: 1.6,
  tints: { field: [0.72, 0.74, 0.78], ashlar: [1.02, 0.98, 0.99], rough: [0.88, 0.88, 0.94], coping: [0.92, 0.9, 0.92] },
  shade: { ashlar: [0.86, 1.12], field: [0.74, 1.16] },
  warmth: 0.05,
  cells: { moulding: 1.02, cornice: 0.764, plinth: 0.98, attic: 1.05 },
  ring: { stones: 41, inner: 0.12, outer: 1.14, hidden: 0.5, uneven: 0.07, out: 0.22, bevel: 0.05, soffit: [0, 0.92], samples: 720 },
  key: { share: 1.4, low: -0.26, high: 1.6, half: [0.46, 0.62], out: 0.46, bevel: 0.07, panel: { inset: 0.15, out: 0.06 } },
  jamb: { from: 1, rows: 3, wide: [1.3, 0.98] },
  impost: { from: 2.58, wide: 1.3, profile: [[-0.1, 0], [0.04, 0.03], [0.04, 0.1], [0.1, 0.15], [0.1, 0.27], [0, 0.32]] },
  plinth: { inner: 12.3, low: -0.7, out: 0.16, proud: 0.14, gap: 14.76, wide: 14.24, until: 16.84, back: 0.4, profile: [[0, 0], [0, 1.7], [-0.14, 1.84]] },
  footing: { low: -5.6, high: -0.62, from: 12.34, until: 16.95, out: 0.08, ledge: [[0, 0], [-0.12, 0.08]] },
  pilaster: { from: 14.9, to: 16.7, out: 0.4, rows: 14, split: [0.58, 0.42], bevel: 0.045, deep: 1 },
  cornice: { at: 11, back: 0.6, profile: [[-0.1, 0], [0.09, 0], [0.09, 0.1], [0.15, 0.16], [0.15, 0.21], [0.5, 0.23], [0.5, 0.44], [0.57, 0.5], [0.57, 0.56], [0, 0.66]] },
  brackets: { half: 0.12, top: 0.22, profile: [[0.1, -0.34], [0.16, -0.2], [0.34, -0.02], [0.42, 0.21]] },
  parapet: { from: 11.58, to: 12.54, set: -0.06, coping: [[-0.05, 0], [0.1, 0.01], [0.1, 0.17], [0.05, 0.22], [-0.5, 0.27]] },
  attic: { half: 4.7, from: 11.6, tall: 1.64, out: 0.14, back: -0.5, coping: [[0, 0], [0.07, 0.02], [0.07, 0.08], [0.2, 0.11], [0.2, 0.26], [-0.5, 0.36]] },
  shoulder: { wide: 1.3, high: 0.66, low: 12.78, out: 0.04, thick: 0.4, steps: 6 },
  pier: { from: 11.6, to: 13, rows: 2, inset: 0.06, set: -0.05, cap: [[-0.1, 0], [0.06, 0.03], [0.06, 0.08], [0.15, 0.11], [0.15, 0.25], [-0.84, 0.62]] },
  returns: { s: 16.66, low: 6.4, steps: [{ from: 1.3, to: -2.5, top: 12.45 }, { from: -2.4, to: -5.8, top: 10.1 }] },
  wings: {
    set: -0.32, back: 1.5,
    coping: [[0, 0], [0.08, 0], [0.08, 0.15], [0.03, 0.2], [-0.6, 0.25]],
    sea: [{ from: 16.6, to: 19.6, low: -7, top: 8.4 }, { from: 19.5, to: 22.3, low: -9, top: 5.9 }],
    land: [{ from: 16.6, to: 19.8, low: 3.6, top: 12 }, { from: 19.7, to: 23, low: 3.6, top: 11.1 }],
  },
} as const;

const LONG_TALL = (STONE_SHEET.long[0][3] - STONE_SHEET.long[0][1]) / STONE_SHEET.size[0] * STONE_SHEET.metres;

export function archPoint(angle: number, outset: number): Pair {
  const across = Math.cos(angle), up = Math.sin(angle), wayS = across / TUNNEL.wall, wayY = up / TUNNEL.rise, long = Math.hypot(wayS, wayY);
  return [across * TUNNEL.wall + wayS / long * outset, TUNNEL.bandTop + up * TUNNEL.rise + wayY / long * outset];
}

export function stoneAngles(random: Random): number[] {
  const { stones, inner, outer, uneven, samples } = FRONT.ring, middle = (outer - inner) / 2, along = [0];
  let before = archPoint(0, middle);
  for (let i = 1; i <= samples; i++) {
    const at = archPoint(Math.PI * i / samples, middle);
    along.push((along[i - 1] ?? 0) + Math.hypot(at[0] - before[0], at[1] - before[1]));
    before = at;
  }
  const shares = Array.from({ length: stones }, (_, i) => i === (stones - 1) / 2 ? FRONT.key.share : 1 + (random() - 0.5) * 2 * uneven), whole = shares.reduce((sum, share) => sum + share, 0), long = along[samples] ?? 1;
  let reached = 0, sample = 0;
  const angles = shares.map((share) => {
    const wanted = reached / whole * long;
    reached += share;
    while (sample < samples && (along[sample + 1] ?? long) < wanted) sample++;
    const low = along[sample] ?? 0, high = along[sample + 1] ?? long;
    return Math.PI * (sample + (wanted - low) / Math.max(high - low, Number.EPSILON)) / samples;
  });
  return [...angles, Math.PI];
}

export function archFloor(outset: number): (s: number) => number {
  const { samples } = FRONT.ring, half = samples / 2, points = Array.from({ length: half + 1 }, (_, i) => archPoint(Math.PI * i / samples, outset)), reach = TUNNEL.wall + outset;
  return (s) => {
    const away = Math.abs(s);
    if (away >= reach) return -Infinity;
    const next = points.findIndex((point) => point[0] <= away), low = points[next - 1], high = points[next];
    if (!high) return points[half]?.[1] ?? 0;
    return low ? lerp(low[1], high[1], (low[0] - away) / Math.max(low[0] - high[0], Number.EPSILON)) : high[1];
  };
}

export function frontStone(mouth: Mouth): THREE.BufferGeometry {
  const random = seededRandom(FRONT.seed + mouth.station), stone = new Masonry(), { face, tints, cells, ring, key, jamb, impost, plinth, footing, pilaster, cornice, brackets, parapet, attic, shoulder, pier, returns, wings } = FRONT;
  const shade = (tint: Triple, range: Pair = FRONT.shade.ashlar): Triple => {
    const bright = between(random, ...range), warm = (random() - 0.5) * 2 * FRONT.warmth;
    return [tint[0] * bright * (1 + warm), tint[1] * bright, tint[2] * bright * (1 - warm)];
  };
  const strip = (tall: number): Patch => slice(patchOf(STONE_SHEET.long, random), tall / LONG_TALL, random()), front = face + ring.out, proud = face + pilaster.out, stoneShade = (): Triple => shade(tints.field, FRONT.shade.field);
  const slabs = dealt(STONE_SHEET.ashlar, random), halves = dealt(STONE_SHEET.half, random);
  const both = (path: readonly Pair[], build: (path: readonly Pair[]) => void): void => {
    build(path);
    build(mirrored(path));
  };

  stone.under = cornice.at;
  const angles = stoneAngles(random);
  for (let i = 0; i < ring.stones; i++) {
    const right = angles[i] ?? 0, left = angles[i + 1] ?? Math.PI, tint = shade(tints.ashlar), low = [archPoint(left, -ring.inner), archPoint(right, -ring.inner)] as const;
    stone.block([low[0], low[1], archPoint(right, ring.outer), archPoint(left, ring.outer)], { front, deep: ring.out, bevel: ring.bevel, sides: [2] }, patchOf(slabs(), random, true), tint);
    ring.soffit.forEach((from, k) => {
      const to = ring.soffit[k + 1] ?? front - ring.bevel;
      stone.quad([[low[0][0], low[0][1], from], [low[1][0], low[1][1], from], [low[1][0], low[1][1], to], [low[0][0], low[0][1], to]], patchOf(slabs(), random, true), tint);
    });
  }
  const crownY = TUNNEL.bandTop + TUNNEL.rise, [foot, head] = key.half, wedge = (inset: number): Four<Pair> => [[-foot + inset, crownY + key.low + inset], [foot - inset, crownY + key.low + inset], [head - inset, crownY + key.high - inset], [-head + inset, crownY + key.high - inset]];
  stone.block(wedge(0), { front: face + key.out, deep: key.out + face, bevel: key.bevel, sides: [0, 1, 2, 3] }, patchOf(slabs(), random, true), shade(tints.ashlar));
  stone.block(wedge(key.panel.inset), { front: face + key.out + key.panel.out, deep: key.panel.out, bevel: key.panel.out / 2, sides: [0, 1, 2, 3] }, patchOf(slabs(), random, true), shade(tints.ashlar));

  stone.under = impost.from;
  const inside = TUNNEL.wall - ring.inner, jambTall = (impost.from - jamb.from) / jamb.rows;
  for (const side of [1, -1]) for (let row = 0; row < jamb.rows; row++) {
    const low = jamb.from + row * jambTall, high = low + jambTall, outer = inside + (jamb.wide[row % 2] ?? jamb.wide[0]), [from, to] = side > 0 ? [inside, outer] : [-outer, -inside], tint = shade(tints.ashlar);
    stone.block([[from, low], [to, low], [to, high], [from, high]], { front, deep: ring.out, bevel: ring.bevel, sides: [side > 0 ? 1 : 3] }, patchOf(slabs(), random), tint);
    ring.soffit.forEach((near, k) => {
      const far = ring.soffit[k + 1] ?? front - ring.bevel, path: readonly [Pair, Pair] = side > 0 ? [[inside, near], [inside, far]] : [[-inside, far], [-inside, near]];
      stone.panel(...path, low, high, patchOf(slabs(), random), tint);
    });
  }
  stone.under = OPEN_SKY;
  both([[inside, 0], [inside, front], [inside + impost.wide, front], [inside + impost.wide, face]], (path) => stone.sweep(path, impost.from, impost.profile, cells.moulding, shade(tints.ashlar), strip));

  stone.under = cornice.at;
  const reach = TUNNEL.wall + ring.hidden;
  stone.wall([[-pilaster.from, face], [-reach, face], [reach, face], [pilaster.from, face]], coursesOf(jamb.from, cornice.at, random), random, stoneShade, archFloor(ring.hidden));

  const pillar = (from: number, to: number, low: number, high: number, rows: number, out: number): void => {
    const tall = (high - low) / rows;
    stone.under = high;
    for (let row = 0; row < rows; row++) {
      const y0 = low + row * tall, y1 = y0 + tall, split = lerp(from, to, pilaster.split[row % 2] ?? 0.5);
      stone.block([[from, y0], [split, y0], [split, y1], [from, y1]], { front: out, deep: pilaster.deep, bevel: pilaster.bevel, sides: [3] }, patchOf(row % 2 === 0 ? slabs() : halves(), random), shade(tints.ashlar));
      stone.block([[split, y0], [to, y0], [to, y1], [split, y1]], { front: out, deep: pilaster.deep, bevel: pilaster.bevel, sides: [1] }, patchOf(row % 2 === 0 ? halves() : slabs(), random), shade(tints.ashlar));
    }
    stone.under = OPEN_SKY;
  };
  for (const side of [1, -1]) {
    const [from, to] = side > 0 ? [pilaster.from, pilaster.to] : [-pilaster.to, -pilaster.from];
    pillar(from, to, jamb.from, cornice.at, pilaster.rows, proud);
    pillar(from + pier.inset, to - pier.inset, pier.from, pier.to, pier.rows, proud + pier.set);
    stone.sweep([[from + pier.inset, cornice.back], [from + pier.inset, proud + pier.set], [to - pier.inset, proud + pier.set], [to - pier.inset, cornice.back]], pier.to, pier.cap, cells.moulding, shade(tints.coping), strip);
  }

  const base = (tall: number): Patch => tall > LONG_TALL ? patchOf(STONE_SHEET.rough, random) : strip(tall);
  both([[plinth.inner, 0], [plinth.inner, front + plinth.out], [plinth.wide, front + plinth.out], [plinth.wide, face + plinth.out], [plinth.gap, face + plinth.out], [plinth.gap, proud + plinth.proud], [plinth.until, proud + plinth.proud], [plinth.until, plinth.back]],
    (path) => stone.sweep(path, plinth.low, plinth.profile, cells.plinth, shade(tints.rough), base));
  const shore: Pair[] = [[footing.from, proud + plinth.proud + footing.out], [footing.until, proud + plinth.proud + footing.out], [footing.until, plinth.back]], seaward = <T extends readonly Pair[]>(path: T, side: number): readonly Pair[] => side > 0 ? path : mirrored(path);
  stone.under = footing.high;
  stone.wall(seaward(shore, mouth.sea), coursesOf(footing.low, footing.high, random), random, stoneShade);
  stone.under = OPEN_SKY;
  stone.sweep(seaward(shore, mouth.sea), footing.high, footing.ledge, cells.moulding, shade(tints.rough), strip);

  const line: Pair[] = [[-pilaster.to, cornice.back], [-pilaster.to, proud], [-pilaster.from, proud], [-pilaster.from, face], [pilaster.from, face], [pilaster.from, proud], [pilaster.to, proud], [pilaster.to, cornice.back]];
  stone.sweep(line, cornice.at, cornice.profile, cells.cornice, tints.ashlar, strip);
  const blocks = Math.round(pilaster.from * 2 / cells.cornice);
  stone.under = cornice.at + brackets.top;
  for (let i = 0; i < blocks; i++) bracket(stone, lerp(-pilaster.from, pilaster.from, (i + 0.5) / blocks), shade(tints.ashlar), strip);

  const wallTop = coursesOf(parapet.from, parapet.to, random);
  stone.under = parapet.to;
  stone.wall([[-pilaster.from - pier.inset * 2, face + parapet.set], [pilaster.from + pier.inset * 2, face + parapet.set]], wallTop, random, stoneShade);
  stone.under = OPEN_SKY;
  stone.sweep([[-pilaster.from - pier.inset * 2, face + parapet.set], [pilaster.from + pier.inset * 2, face + parapet.set]], parapet.to, parapet.coping, cells.moulding, tints.coping, strip);
  const tablet: Pair[] = [[-attic.half, face + attic.back], [-attic.half, face + attic.out], [attic.half, face + attic.out], [attic.half, face + attic.back]];
  stone.under = attic.from + attic.tall;
  stone.sweep(tablet, attic.from, [[0, 0], [0, attic.tall / 2], [0, attic.tall]], cells.attic, tints.ashlar, () => patchOf(slabs(), random));
  stone.under = OPEN_SKY;
  stone.sweep(tablet, attic.from + attic.tall, attic.coping, cells.moulding, tints.coping, strip);
  for (const side of [1, -1]) for (let step = 0; step < shoulder.steps; step++) {
    const at = (share: number): Pair => [side * (attic.half + shoulder.wide * share), shoulder.low + shoulder.high * (1 - Math.sqrt(1 - (1 - share) ** 2))], near = at(step / shoulder.steps), far = at((step + 1) / shoulder.steps), [a, b] = side > 0 ? [near, far] : [far, near], out = face + shoulder.out;
    stone.quad([[a[0], shoulder.low - 0.1, out], [b[0], shoulder.low - 0.1, out], [b[0], b[1], out], [a[0], a[1], out]], strip(shoulder.high), tints.ashlar);
    stone.quad([[a[0], a[1], out], [b[0], b[1], out], [b[0], b[1], out - shoulder.thick], [a[0], a[1], out - shoulder.thick]], strip(shoulder.thick), tints.coping);
  }

  const lined = (path: readonly Pair[], low: number, top: number): void => {
    stone.under = top;
    stone.wall(path, coursesOf(low, top, random), random, stoneShade);
    stone.under = OPEN_SKY;
    stone.sweep(path, top, wings.coping, cells.moulding, shade(tints.coping), strip);
  };
  for (const [side, pieces] of [[mouth.sea, wings.sea], [-mouth.sea, wings.land]] as const) for (const { from, to, low, top } of pieces) lined(seaward([[from, face + wings.set], [to, face + wings.set], [to, face + wings.set - wings.back]], side), low, top);
  for (const { from, to, top } of returns.steps) lined(seaward([[returns.s, from], [returns.s, to]], mouth.sea), returns.low, top);
  return stone.geometry().applyMatrix4(mouthMatrix(mouth));
}

function bracket(stone: Masonry, s: number, tint: Triple, strip: (tall: number) => Patch): void {
  const { face, cornice, brackets: { half, profile } } = FRONT, at = (across: number, [out, up]: Pair): Triple => [s + across, cornice.at + up, face + out], wall = (across: number, [, up]: Pair): Triple => [s + across, cornice.at + up, face];
  profile.slice(1).forEach((high, j) => {
    const low = profile[j] ?? high, patch = strip(Math.hypot(high[0] - low[0], high[1] - low[1]));
    stone.quad([at(-half, low), at(half, low), at(half, high), at(-half, high)], patch, tint);
    stone.quad([at(half, low), wall(half, low), wall(half, high), at(half, high)], patch, tint);
    stone.quad([wall(-half, low), at(-half, low), at(-half, high), wall(-half, high)], patch, tint);
  });
  const [bottom] = profile;
  stone.quad([wall(-half, bottom), wall(half, bottom), at(half, bottom), at(-half, bottom)], strip(bottom[0]), tint);
}
