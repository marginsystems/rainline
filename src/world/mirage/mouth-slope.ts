import * as THREE from 'three';
import { clamp, lerp, mod, smoothstep } from '../../../sim/math.ts';
import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { between, seededRandom } from '../random.ts';
import { PLANT_ROW, ROCK_ROW, type Dress } from './dress.ts';
import { LAND, layeredNoise } from './ground-plan.ts';
import type { Pair } from './masonry.ts';
import { atMouth, inWorld, mouths, type Mouth } from './mouth.ts';
import type { Triple } from './solid.ts';

export interface MouthRock {
  readonly piece: string;
  readonly flank: number;
  readonly above?: number;
  readonly level?: number;
  readonly out: number;
  readonly turn: number;
  readonly pitch: number;
  readonly scale: number;
  readonly tall: number;
}

export interface MouthPlants {
  readonly kinds: readonly string[];
  readonly flank: Pair;
  readonly out: Pair;
  readonly count: number;
  readonly scale: Pair;
  readonly level?: Pair;
  readonly lean?: Pair;
}

export const SLOPE = {
  seed: 47,
  window: { flank: [-34, 50], out: [-22, 13], cell: 3, reach: 70, sunk: 2.5, slack: 1e-6 },
  under: 0.6,
  over: 0.1,
  crag: { metres: 5.2, high: 1.5 },
  fill: {
    flanks: [-32, -30.6, -29.2, -27.8, -26.4, -25, -23.6, -23, -22, -20.8, -19.8, -19.6, -18.2, -16.8, -16.5, -15, -13.5, -12, -10.4, -8.8, -7.2, -5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4, 7.2, 8.8, 10.4, 12, 13.5, 15, 16.62],
    outs: [0.95, 0.3, -0.4, -1.2, -2.1, -3.1, -4.3, -5.8, -7.6], behind: -2.2, least: 7.8, up: 3.4, down: 6.5,
    levels: [[-32, 11.2], [-23.1, 11.2], [-23, 10.7], [-19.8, 10.7], [-19.6, 11.6], [-16.8, 11.6], [-16.5, 12.35], [16.7, 12.35]],
    skirt: 7, skirtFrom: -17,
  },
  shoulder: {
    flanks: [16.6, 17.6, 18.6, 19.5, 19.64, 20.6, 21.5, 22.3, 23.2, 24.4, 25.7, 27, 28.5, 30, 31.6, 33.2, 35, 37, 39, 41.5, 44, 47],
    outs: [9.4, 8.2, 6.9, 5.7, 4.6, 3.6, 2.6, 1.7, 1.05, 0.75, -0.4, -1.5, -2.6, -4, -5.6, -7.4, -9.4, -11.6, -14, -16.6, -19.4],
    walls: [[16.6, 8.3], [19.5, 8.3], [19.64, 5.8], [22.3, 5.8]], held: 0.9,
    ridge: [[16.6, 7.6], [20, 6], [23, 4.2], [27, 1], [30, -2], [34, -6.6], [38, -12.6], [47, -25]],
    from: 8.5, crest: -1.5, fall: 0.45, merge: [-7, -18.5],
  },
  rocks: [
    { piece: 'long-b', flank: 29.6, level: -0.7, out: 3.4, turn: -0.3, pitch: 0, scale: 1.06, tall: 1.04 },
    { piece: 'long-a', flank: 33, level: -6.4, out: 5.4, turn: -0.18, pitch: 0, scale: 0.98, tall: 1.04 },
    { piece: 'long-b', flank: 40, level: -12.2, out: 5.2, turn: 0.1, pitch: 0, scale: 1.05, tall: 1.05 },
    { piece: 'layer-a', flank: 25.1, level: -2.6, out: 5.6, turn: 0, pitch: 0, scale: 1.35, tall: 1.35 },
    { piece: 'layer-b', flank: 22.8, level: -4.9, out: 6.2, turn: -0.1, pitch: 0, scale: 1.3, tall: 1.15 },
    { piece: 'layer-a', flank: 19.6, level: -4.4, out: 4.4, turn: -0.2, pitch: 0, scale: 1.05, tall: 1.05 },
    { piece: 'layer-a', flank: 26.6, level: -5.6, out: 6.2, turn: -0.25, pitch: 0, scale: 1.4, tall: 1 },
    { piece: 'layer-b', flank: -21.6, above: -1.3, out: 1.5, turn: 0.1, pitch: 0, scale: 1.25, tall: 0.95 },
    { piece: 'layer-a', flank: -26.8, above: -2.4, out: 2.2, turn: -0.15, pitch: 0, scale: 1.55, tall: 1 },
  ] as readonly MouthRock[],
  kit: { long: [20.2, 6.6], round: [8.3, 4.4], layer: [5, 3.8], ledge: [2.7, 2.1] },
  clear: { flank: [-24, 24], out: 0.6, most: 9 },
  dry: 0.9,
  sunk: 0.05,
  swing: 0.5,
  pale: 0.6,
  plants: [
    { kinds: ['umbrella'], flank: [0, 4], out: [-15, -11], count: 1, scale: [0.72, 0.86] },
    { kinds: ['umbrella'], flank: [7, 15], out: [-17, -10], count: 2, scale: [0.66, 0.95] },
    { kinds: ['cypress'], flank: [-19, -15], out: [-9, -6], count: 2, scale: [0.6, 0.85] },
    { kinds: ['burchell', 'lucida', 'scrub'], flank: [-16, 16], out: [-4, 0], count: 22, scale: [0.6, 1.15] },
    { kinds: ['burchell', 'lucida', 'didelta'], flank: [-31, -17], out: [-7, 0], count: 18, scale: [0.6, 1.15] },
    { kinds: ['burchell', 'lucida', 'didelta', 'scrub'], flank: [17.5, 43], out: [-4, 8.4], count: 58, scale: [0.6, 1.3] },
    { kinds: ['grass'], flank: [-17, 17], out: [0.3, 1.05], count: 46, scale: [0.5, 1.1] },
    { kinds: ['grass', 'didelta'], flank: [-31, 17], out: [-7, 0.4], count: 64, scale: [0.7, 1.3] },
    { kinds: ['grass', 'straw', 'rooibos'], flank: [17.5, 43], out: [-3, 8.4], count: 48, scale: [0.6, 1.2] },
    { kinds: ['straw', 'lucida', 'burchell'], flank: [-14.6, -4.9], out: [1.66, 1.9], count: 8, scale: [0.2, 0.46], level: [11.62, 11.66] },
    { kinds: ['straw', 'lucida', 'burchell'], flank: [4.9, 14.6], out: [1.66, 1.9], count: 7, scale: [0.2, 0.46], level: [11.62, 11.66] },
    { kinds: ['straw', 'didelta', 'lucida'], flank: [-14.6, -6.2], out: [1.2, 1.42], count: 6, scale: [0.2, 0.5], level: [12.74, 12.78] },
    { kinds: ['straw', 'didelta', 'lucida'], flank: [6.2, 14.6], out: [1.2, 1.42], count: 5, scale: [0.2, 0.5], level: [12.74, 12.78] },
    { kinds: ['lucida', 'burchell', 'didelta'], flank: [-14.6, -4], out: [1.44, 1.52], count: 6, scale: [0.35, 0.75], level: [8.7, 10.5], lean: [0.6, 1.1] },
    { kinds: ['lucida', 'burchell', 'didelta'], flank: [4, 14.6], out: [1.44, 1.52], count: 5, scale: [0.35, 0.75], level: [8.7, 10.5], lean: [0.6, 1.1] },
    { kinds: ['straw', 'lucida', 'burchell'], flank: [16.9, 19.4], out: [0.8, 1.05], count: 5, scale: [0.3, 0.7], level: [8.58, 8.62] },
    { kinds: ['straw', 'lucida', 'burchell'], flank: [19.8, 22.4], out: [0.8, 1.05], count: 5, scale: [0.3, 0.7], level: [6.08, 6.12] },
    { kinds: ['lucida', 'burchell', 'didelta'], flank: [16.9, 22.2], out: [1.12, 1.2], count: 7, scale: [0.4, 0.9], level: [0.5, 5.2], lean: [0.5, 1.05] },
    { kinds: ['grass', 'straw', 'rooibos'], flank: [-17, -12.95], out: [2.2, 3.1], count: 16, scale: [0.4, 0.9], level: [0, 0.04] },
    { kinds: ['grass', 'straw', 'rooibos'], flank: [12.95, 15], out: [2.2, 3.1], count: 10, scale: [0.4, 0.9], level: [-0.5, -0.4] },
  ] as readonly MouthPlants[],
} as const;

type Triangle = readonly [Triple, Triple, Triple];
export type Heights = (flank: number, out: number) => number;

export function heightsAt(geometry: THREE.BufferGeometry, mouth: Mouth): Heights {
  const position = geometry.getAttribute('position'), index = geometry.getIndex(), { flank: [fromFlank, toFlank], out: [fromOut, toOut], cell, sunk } = SLOPE.window, wide = Math.ceil((toFlank - fromFlank) / cell), deep = Math.ceil((toOut - fromOut) / cell), bins = Array.from({ length: wide * deep }, (): Triangle[] => []), floor = LAND.seaLevel - sunk - mouth.lift;
  const near = (at: number): boolean => Math.hypot(position.getX(at) - mouth.at[0], position.getZ(at) - mouth.at[1]) < SLOPE.window.reach, corner = (at: number): Triple => {
    const [s, y, out] = atMouth(mouth, position.getX(at), position.getY(at), position.getZ(at));
    return [s * mouth.sea, y, out];
  };
  for (let i = 0; i < (index?.count ?? 0); i += 3) {
    const first = index?.getX(i) ?? 0;
    if (!near(first)) continue;
    const a = corner(first), b = corner(index?.getX(i + 1) ?? 0), c = corner(index?.getX(i + 2) ?? 0), span = (at: 0 | 2, from: number, most: number): Pair => [Math.max(Math.floor((Math.min(a[at], b[at], c[at]) - from) / cell), 0), Math.min(Math.floor((Math.max(a[at], b[at], c[at]) - from) / cell), most - 1)], [left, right] = span(0, fromFlank, wide), [back, front] = span(2, fromOut, deep);
    for (let column = left; column <= right; column++) for (let row = back; row <= front; row++) bins[row * wide + column]?.push([a, b, c]);
  }
  return (flank, out) => {
    let high = floor;
    for (const [a, b, c] of bins[Math.floor((out - fromOut) / cell) * wide + Math.floor((flank - fromFlank) / cell)] ?? []) {
      const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (area === 0) continue;
      const u = ((b[2] - c[2]) * (flank - c[0]) + (c[0] - b[0]) * (out - c[2])) / area, v = ((c[2] - a[2]) * (flank - c[0]) + (a[0] - c[0]) * (out - c[2])) / area, w = 1 - u - v;
      if (Math.min(u, v, w) >= -SLOPE.window.slack) high = Math.max(high, u * a[1] + v * b[1] + w * c[1]);
    }
    return high;
  };
}

function levelOf(levels: readonly Pair[], flank: number): number {
  const next = levels.findIndex(([at]) => at >= flank), high = levels[next], low = levels[next - 1];
  if (!high) return levels[levels.length - 1]?.[1] ?? 0;
  return low ? lerp(low[1], high[1], (flank - low[0]) / (high[0] - low[0])) : high[1];
}

const crag = (mouth: Mouth, flank: number, out: number): number => (layeredNoise(flank / SLOPE.crag.metres + mouth.station, out / SLOPE.crag.metres, 3) - 0.5) * 2 * SLOPE.crag.high;

export function fillHeight(mouth: Mouth, land: Heights, flank: number, out: number): number {
  const { levels, behind, least, up, down, outs } = SLOPE.fill, level = levelOf(levels, flank), ground = Math.max(land(flank, Math.min(out, behind)), least), share = clamp((outs[0] - out) / (ground > level ? up : down), 0, 1);
  return lerp(level, ground + SLOPE.over, smoothstep(0, 1, share)) + crag(mouth, flank, out) * 0.4 * Math.sin(share * Math.PI);
}

export function shoulderHeight(mouth: Mouth, land: Heights, flank: number, out: number): number {
  const { walls, held, ridge, from, crest, fall, merge } = SLOPE.shoulder, here = land(flank, out), top = levelOf(ridge, flank), walled = flank <= (walls[walls.length - 1]?.[0] ?? 0);
  if (walled && out > held) return here - SLOPE.under;
  const share = smoothstep(0, 1, clamp((from - out) / (from - crest), 0, 1)), front = walled ? lerp(levelOf(walls, flank), top, smoothstep(held, crest, out)) : lerp(land(flank, from), top, share);
  const slope = lerp(front - Math.max(0, crest - out) * fall + crag(mouth, flank, out) * (walled ? 0 : Math.sin(share * Math.PI)), here - SLOPE.under, smoothstep(...merge, out));
  return slope > here ? slope : here - SLOPE.under;
}

const last = (values: readonly number[]): number => values[values.length - 1] ?? 0;

export function soilHeight(mouth: Mouth, land: Heights, flank: number, out: number): number {
  const { fill, shoulder } = SLOPE;
  if (flank > shoulder.flanks[0]) return flank < last(shoulder.flanks) && out < shoulder.from && out > last(shoulder.outs) ? Math.max(shoulderHeight(mouth, land, flank, out), land(flank, out)) : land(flank, out);
  return out > last(fill.outs) ? fillHeight(mouth, land, flank, out) : land(flank, out);
}

function sheet(mouth: Mouth, flanks: readonly number[], outs: readonly number[], height: (flank: number, out: number) => number): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (const flank of flanks) for (const out of outs) {
    positions.push(...inWorld(mouth, [flank * mouth.sea, height(flank, out), out]));
    uvs.push(flank, out);
  }
  for (let i = 0; i < flanks.length - 1; i++) for (let k = 0; k < outs.length - 1; k++) {
    const a = i * outs.length + k, b = a + outs.length;
    indices.push(...(mouth.sea > 0 ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, b, a + 1, b + 1]));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function mouthBanks(track: Track, land: THREE.BufferGeometry): THREE.BufferGeometry[] {
  return mouths(track).flatMap((mouth) => {
    const ground = heightsAt(land, mouth), { fill, shoulder } = SLOPE;
    return [
      sheet(mouth, fill.flanks, [fill.outs[0] + 0.3, ...fill.outs], (flank, out) => {
        if (out > fill.outs[0]) return fillHeight(mouth, ground, flank, fill.outs[0]) - (flank < fill.skirtFrom ? fill.skirt : 0);
        return flank === fill.flanks[0] || out === last(fill.outs) ? ground(flank, Math.min(out, fill.behind)) - SLOPE.under : fillHeight(mouth, ground, flank, out);
      }),
      sheet(mouth, shoulder.flanks, shoulder.outs, (flank, out) => flank === last(shoulder.flanks) || out > shoulder.from || out === last(shoulder.outs) ? ground(flank, out) - SLOPE.under : shoulderHeight(mouth, ground, flank, out)),
    ];
  });
}

const twinOf = (piece: string): string => piece.endsWith('-a') ? `${piece.slice(0, -1)}b` : `${piece.slice(0, -1)}a`;

export function mouthRocks(track: Track, land: THREE.BufferGeometry, names: readonly string[]): Float32Array {
  const random = seededRandom(SLOPE.seed), wide = Object.keys(ROCK_ROW).length;
  return Float32Array.from(mouths(track).flatMap((mouth) => {
    const ground = heightsAt(land, mouth);
    return SLOPE.rocks.flatMap(({ piece, flank, above = 0, level, out, turn, pitch, scale, tall }) => {
      const row = new Array<number>(wide).fill(0), at = inWorld(mouth, [flank * mouth.sea, level ?? soilHeight(mouth, ground, flank, out) + above, out]), way = turn * mouth.sea, index = names.indexOf(mouth.sea > 0 ? piece : twinOf(piece));
      if (index < 0) return [];
      row[ROCK_ROW.piece] = index;
      row[ROCK_ROW.x] = at[0];
      row[ROCK_ROW.y] = at[1];
      row[ROCK_ROW.z] = at[2];
      row[ROCK_ROW.yaw] = Math.atan2(mouth.right[0] * Math.sin(way) + mouth.out[0] * Math.cos(way), mouth.right[1] * Math.sin(way) + mouth.out[1] * Math.cos(way));
      row[ROCK_ROW.pitch] = pitch;
      row[ROCK_ROW.scale] = scale;
      row[ROCK_ROW.tall] = tall;
      row[ROCK_ROW.station] = mod(mouth.station + mouth.toward * out, COURSE_METRES);
      row[ROCK_ROW.seed] = lerp(SLOPE.pale, 1, random());
      row[ROCK_ROW.wide] = -flank;
      return row;
    });
  }));
}

export function clearFront(track: Track, rocks: Float32Array, names: readonly string[]): Float32Array {
  const cleared = rocks.slice(), wide = Object.keys(ROCK_ROW).length, { kit, clear } = SLOPE;
  for (const mouth of mouths(track)) for (let row = 0; row < rocks.length; row += wide) {
    const read = (field: keyof typeof ROCK_ROW): number => rocks[row + ROCK_ROW[field]] ?? 0, [s, , out] = atMouth(mouth, read('x'), read('y'), read('z')), size = Object.entries(kit).find(([set]) => names[read('piece')]?.startsWith(set))?.[1];
    if (!size || out > clear.out || Math.hypot(s, out) > SLOPE.window.reach) continue;
    const half = size[0] / 2 * read('scale'), deep = size[1] * read('scale'), way: Pair = [Math.sin(read('yaw')), Math.cos(read('yaw'))], faceS = way[0] * mouth.right[0] + way[1] * mouth.right[1], faceOut = way[0] * mouth.out[0] + way[1] * mouth.out[1];
    const near = (across: number, ahead: number): number => across + Math.abs(ahead) * half, flank = s * mouth.sea, left = flank - near(Math.max(0, faceS * mouth.sea * deep), faceOut), right = flank + near(Math.max(0, -faceS * mouth.sea * deep), faceOut), over = out + near(Math.max(0, -faceOut * deep), faceS) - clear.out;
    if (over <= 0 || over > clear.most || right < clear.flank[0] || left > clear.flank[1]) continue;
    cleared[row + ROCK_ROW.x] = read('x') - mouth.out[0] * over;
    cleared[row + ROCK_ROW.z] = read('z') - mouth.out[1] * over;
  }
  return cleared;
}

export function yawToward(row: number, lean: number, heading: number): number {
  const across = lean * Math.cos(row), ahead = lean * Math.sin(row);
  return heading - Math.atan2(-Math.sin(across), Math.cos(across) * Math.sin(ahead));
}

export function mouthPlants(track: Track, land: THREE.BufferGeometry, names: readonly string[], before = 0): Float32Array {
  const random = seededRandom(SLOPE.seed + 1), wide = Object.keys(PLANT_ROW).length, rows: number[][] = [];
  for (const mouth of mouths(track)) {
    const ground = heightsAt(land, mouth), away = Math.atan2(mouth.out[0], mouth.out[1]);
    for (const { kinds, flank: flanks, out: outs, count, scale, level, lean: leans } of SLOPE.plants) {
      const pieces = names.flatMap((name, piece) => kinds.includes(name.split('-')[0] ?? '') ? [piece] : []);
      for (let i = 0; i < count && pieces.length > 0; i++) {
        const flank = between(random, ...flanks), out = between(random, ...outs), y = level ? between(random, ...level) : soilHeight(mouth, ground, flank, out), at = inWorld(mouth, [flank * mouth.sea, y - SLOPE.sunk, out]), piece = pieces[Math.floor(random() * pieces.length)] ?? 0, size = between(random, ...scale), turn = random(), lean = leans ? between(random, ...leans) : (random() - 0.5) * 0.3, seed = random();
        if (at[1] < LAND.seaLevel + SLOPE.dry) continue;
        const row = new Array<number>(wide).fill(0);
        row[PLANT_ROW.piece] = piece;
        row[PLANT_ROW.x] = at[0];
        row[PLANT_ROW.y] = at[1];
        row[PLANT_ROW.z] = at[2];
        row[PLANT_ROW.yaw] = leans ? yawToward(before + rows.length, lean, away + (turn - 0.5) * 2 * SLOPE.swing) : turn * Math.PI * 2;
        row[PLANT_ROW.lean] = lean;
        row[PLANT_ROW.scale] = size;
        row[PLANT_ROW.station] = mod(mouth.station + mouth.toward * out, COURSE_METRES);
        row[PLANT_ROW.seed] = seed;
        rows.push(row);
      }
    }
  }
  return Float32Array.from(rows.flat());
}

const joined = (first: Float32Array, second: Float32Array): Float32Array => {
  const all = new Float32Array(first.length + second.length);
  all.set(first);
  all.set(second, first.length);
  return all;
};

export const withMouthDress = (track: Track, land: THREE.BufferGeometry, dress: Dress): Dress =>
  ({ ...dress, rocks: joined(clearFront(track, dress.rocks, dress.note.rocks), mouthRocks(track, land, dress.note.rocks)), plants: joined(dress.plants, mouthPlants(track, land, dress.note.plants, dress.plants.length / Object.keys(PLANT_ROW).length)) });
