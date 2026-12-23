import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { STATION } from '../../sim/mirage/course.ts';
import { PLANT_ROW, ROCK_ROW } from '../../src/world/mirage/dress.ts';
import { gradientNoise, rolling } from '../../src/world/mirage/field-noise.ts';
import { inHeadland, LAND } from '../../src/world/mirage/ground-plan.ts';
import { seededRandom } from '../../src/world/random.ts';
import { openLedges } from './cover.ts';
import type { GlbPart } from './kit.ts';
import { PLANTS, type Ground } from './scatter.ts';

export const CAPE_DRESS = {
  area: { x: [-60, 264], z: [-236, 96] },
  behind: 22,
  ends: { behind: 17, lateral: -17 },
  lateral: [-110, -20],
  feel: 3,
  bend: 0.7,
  overlap: 0.6,
  layered: 1.8,
  behindTop: { metres: 9, over: 0.5 },
  turn: 0.16,
  lean: [0.05, 0.24],
  tall: [0.86, 1.16],
  root: 0.1,
  search: 0.4,
  shown: 0.16,
  proud: 0.6,
  riser: { from: [0.42, 0.62], to: [0.94, 1], least: 0.1 },
  dry: LAND.seaLevel + 1.2,
  crags: [
    { kind: 'long', seed: 5519, step: 5, share: 0.7, scale: [0.62, 1.12], steep: [0.7, 3.4], level: [LAND.seaLevel - 2, 40], above: [0.12, 0.42] },
    { kind: 'layer', seed: 5520, step: 3.8, share: 0.9, scale: [1.1, 2.5], steep: [0.6, 3.4], level: [LAND.seaLevel - 1, 40], above: [0.15, 0.5] },
    { kind: 'ledge', seed: 5521, step: 3.6, share: 0.5, scale: [1.4, 3.1], steep: [0.45, 2.8], level: [LAND.seaLevel + 0.6, 40], above: [0.15, 0.5] },
  ],
  boulders: { kind: 'round', seed: 5522, step: 4.6, share: 0.5, scale: [0.3, 0.95], steep: [0, 2.4], level: [LAND.seaLevel - 2.6, LAND.seaLevel + 1.6], above: [0.5, 0.8] },
  bushes: {
    seed: 5523, step: 2.1, clump: 19, thin: 0.05, thick: 0.62, steep: [1.5, 3], gain: [0.95, 1.5], sunk: [0.06, 0.16], low: LAND.seaLevel + 1.6,
    riser: 0.4, tread: { until: [0.16, 0.36], from: [0.88, 0.98] }, top: { level: 26, steep: [0.3, 0.6] },
    mix: [['scrub', 4], ['lucida', 4.4], ['burchell', 4], ['didelta', 1], ['rooibos', 1.4], ['grass', 1.6], ['olive', 0.5], ['agave', 0.4]] as readonly (readonly [string, number])[],
  },
} as const;

interface Standing { readonly x: number; readonly y: number; readonly z: number; readonly half: number }

interface Fall { readonly gx: number; readonly gz: number; readonly steep: number }

function fallAt(ground: Ground, x: number, z: number, feel: number = CAPE_DRESS.feel): Fall {
  const gx = (ground.height(x + feel, z) - ground.height(x - feel, z)) / (feel * 2), gz = (ground.height(x, z + feel) - ground.height(x, z - feel)) / (feel * 2);
  return { gx, gz, steep: Math.hypot(gx, gz) };
}

export function onCape(station: number, lateral: number): boolean {
  const { behind, lateral: [most, least] } = CAPE_DRESS;
  return inHeadland(station) && lateral > most && lateral < least && station > STATION.tunnelFrom + behind && station < STATION.tunnelTo - behind;
}

export function clearOfMouths(ground: Ground, x: number, z: number, yaw: number, half: number): boolean {
  const { ends } = CAPE_DRESS;
  return [-half, 0, half].every((side) => {
    const px = x + Math.cos(yaw) * side, pz = z - Math.sin(yaw) * side, station = ground.at('station', px, pz);
    return ground.at('lateral', px, pz) < ends.lateral && station > STATION.tunnelFrom + ends.behind && station < STATION.tunnelTo - ends.behind;
  });
}

const extent = (corners: Float32Array, axis: number): number => corners.reduce((most, value, i) => i % 3 === axis ? Math.max(most, Math.abs(value)) : most, 0);

interface Seat { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly pitch: number; readonly scale: number; readonly tall: number }

export function seated(ground: Ground, corners: Float32Array, { x, y, z, yaw, pitch, scale, tall }: Seat, root: number): { readonly hangs: number; readonly shown: number; readonly proud: number } {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  let hangs = -Infinity, proud = -Infinity, above = 0;
  for (let i = 0; i < corners.length; i += 3) {
    const side = (corners[i] ?? 0) * scale, high = (corners[i + 1] ?? 0) * scale * tall, deep = (corners[i + 2] ?? 0) * scale, ahead = high * sp + deep * cp;
    const over = y + high * cp - deep * sp - ground.height(x + side * cy + ahead * sy, z - side * sy + ahead * cy);
    if (high < root) hangs = Math.max(hangs, over);
    proud = Math.max(proud, over);
    if (over > 0) above++;
  }
  return { hangs, proud, shown: above * 3 / Math.max(corners.length, 1) };
}

export function capeRocks(ground: Ground, parts: readonly GlbPart[], names: readonly string[]): Float32Array {
  const { area, behindTop, boulders, riser } = CAPE_DRESS, levels = openLedges(), wide = Object.keys(ROCK_ROW).length, rows: number[] = [], standing: Standing[] = [];
  const shapes = new Map(names.map((name) => {
    const corners = parts.find((piece) => piece.name === `${name}-far`)?.position ?? new Float32Array();
    return [name, { corners, high: extent(corners, 1), half: extent(corners, 0) }] as const;
  }));
  for (const { kind, seed, step, share, scale: scales, steep: slopes, level, above } of [...CAPE_DRESS.crags, boulders]) {
    const random = seededRandom(seed), pieces = names.filter((name) => name.startsWith(`${kind}-`)), loose = kind === boulders.kind;
    for (let row = area.z[0]; row < area.z[1]; row += step) for (let column = area.x[0]; column < area.x[1]; column += step) {
      const onX = column + (random() - 0.5) * step, onZ = row + (random() - 0.5) * step, luck = random(), size = random(), which = random(), turn = random() - 0.5, lean = random(), squash = random(), show = random(), look = random();
      const station = ground.at('station', onX, onZ), lateral = ground.at('lateral', onX, onZ), here = ground.height(onX, onZ), name = pieces[Math.floor(which * pieces.length)], shape = shapes.get(name ?? '');
      if (luck > share || !name || !shape || !onCape(station, lateral) || here < level[0] || here > level[1]) continue;
      const rung = levels(onX, onZ, here), rest = rung - Math.floor(rung), banded = lerp(riser.least, 1, smoothstep(riser.from[0], riser.from[1], rest) * (1 - smoothstep(riser.to[0], riser.to[1], rest)));
      if (!loose && luck > share * banded) continue;
      const scale = lerp(scales[0], scales[1], size), tall = lerp(CAPE_DRESS.tall[0], CAPE_DRESS.tall[1], squash), high = shape.high * scale * tall, half = shape.half * scale;
      const { gx, gz, steep } = fallAt(ground, onX, onZ, Math.max(CAPE_DRESS.feel, half * CAPE_DRESS.bend)), yaw = Math.atan2(-gx, -gz) + turn * 2 * (loose ? Math.PI : CAPE_DRESS.turn), pitch = loose ? 0 : lerp(CAPE_DRESS.lean[0], CAPE_DRESS.lean[1], lean);
      if (steep < slopes[0] || steep > slopes[1]) continue;
      const top = here + high * lerp(above[0], above[1], show), seat = (ahead: number): Seat => ({ x: onX + Math.sin(yaw) * ahead, y: top - high, z: onZ + Math.cos(yaw) * ahead, yaw, pitch, scale, tall }), root = high * CAPE_DRESS.root;
      const uphill = behindTop.metres / Math.max(steep, CAPE_DRESS.search);
      if (!loose && (top < CAPE_DRESS.dry || ground.height(onX + gx * uphill, onZ + gz * uphill) < top + high * behindTop.over)) continue;
      let ahead = loose ? 0 : high / Math.max(steep, slopes[0]);
      while (ahead > 0 && seated(ground, shape.corners, seat(ahead), root).hangs > 0) ahead -= CAPE_DRESS.search;
      const at = seat(Math.max(ahead, 0));
      const sits = seated(ground, shape.corners, at, root);
      if (!loose && (ahead <= 0 || sits.shown < CAPE_DRESS.shown || sits.proud > high * CAPE_DRESS.proud)) continue;
      if (!onCape(ground.at('station', at.x, at.z), Math.max(ground.at('lateral', at.x, at.z), CAPE_DRESS.lateral[0] + 1)) || !clearOfMouths(ground, at.x, at.z, yaw, half)) continue;
      if (standing.some((other) => Math.hypot(other.x - at.x, (other.y - at.y) * CAPE_DRESS.layered, other.z - at.z) < (other.half + half) * CAPE_DRESS.overlap)) continue;
      standing.push({ x: at.x, y: at.y, z: at.z, half });
      const made = new Array<number>(wide).fill(0);
      made[ROCK_ROW.piece] = names.indexOf(name);
      made[ROCK_ROW.x] = at.x;
      made[ROCK_ROW.y] = at.y;
      made[ROCK_ROW.z] = at.z;
      made[ROCK_ROW.yaw] = yaw;
      made[ROCK_ROW.pitch] = pitch;
      made[ROCK_ROW.scale] = scale;
      made[ROCK_ROW.tall] = tall;
      made[ROCK_ROW.station] = station;
      made[ROCK_ROW.seed] = look;
      made[ROCK_ROW.wide] = lateral;
      rows.push(...made);
    }
  }
  return Float32Array.from(rows);
}

export function capePlants(ground: Ground, names: readonly string[]): Float32Array {
  const { area, bushes } = CAPE_DRESS, { tread, top } = bushes, levels = openLedges(), random = seededRandom(bushes.seed), clumps = rolling(gradientNoise(bushes.seed), 3), wide = Object.keys(PLANT_ROW).length, rows: number[] = [], all = bushes.mix.reduce((sum, [, share]) => sum + share, 0);
  const choose = (luck: number): string => {
    let left = luck * all;
    for (const [kind, share] of bushes.mix) if ((left -= share) <= 0) return kind;
    return bushes.mix[0]?.[0] ?? 'scrub';
  };
  for (let row = area.z[0]; row < area.z[1]; row += bushes.step) for (let column = area.x[0]; column < area.x[1]; column += bushes.step) {
    const x = column + (random() - 0.5) * bushes.step, z = row + (random() - 0.5) * bushes.step, luck = random(), which = random(), end = random(), size = random(), gain = random(), turn = random(), lean = random(), look = random();
    const station = ground.at('station', x, z), lateral = ground.at('lateral', x, z), y = ground.height(x, z);
    if (!onCape(station, lateral) || y < bushes.low) continue;
    const { steep } = fallAt(ground, x, z), thick = clamp(0.5 + clumps(x / bushes.clump, z / bushes.clump) * 1.5, 0, 1);
    const rung = levels(x, z, y), rest = rung - Math.floor(rung), flat = Math.max(1 - smoothstep(tread.until[0], tread.until[1], rest), smoothstep(tread.from[0], tread.from[1], rest)), clear = y > top.level ? smoothstep(top.steep[0], top.steep[1], steep) : 1;
    if (luck > lerp(bushes.thin, bushes.thick, thick) * lerp(bushes.riser, 1, flat) * clear * (1 - smoothstep(bushes.steep[0], bushes.steep[1], steep))) continue;
    const kind = choose(which), variants = names.filter((name) => name.startsWith(`${kind}-`)), name = variants[Math.floor(end * variants.length)], [low = 1, high = 1] = PLANTS.sizes[kind] ?? [];
    if (!name) continue;
    const made = new Array<number>(wide).fill(0);
    made[PLANT_ROW.piece] = names.indexOf(name);
    made[PLANT_ROW.x] = x;
    made[PLANT_ROW.y] = y - bushes.sunk[0] - bushes.sunk[1] * steep;
    made[PLANT_ROW.z] = z;
    made[PLANT_ROW.yaw] = turn * Math.PI * 2;
    made[PLANT_ROW.lean] = lean * 0.16;
    made[PLANT_ROW.scale] = lerp(low, high, size) * lerp(bushes.gain[0], bushes.gain[1], gain);
    made[PLANT_ROW.station] = station;
    made[PLANT_ROW.seed] = look;
    rows.push(...made);
  }
  return Float32Array.from(rows);
}

export function joinRows(first: Float32Array, second: Float32Array): Float32Array {
  const all = new Float32Array(first.length + second.length);
  all.set(first);
  all.set(second, first.length);
  return all;
}
