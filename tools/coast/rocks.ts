import { lerp, mod } from '../../sim/math.ts';
import { roadLift, STATION } from '../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../sim/track.ts';
import { between, seededRandom } from '../../src/world/random.ts';
import { harbourSite, inHeadland, insideHarbour, LAND, terraced } from '../../src/world/mirage/ground-plan.ts';
import { ROCK_ROW } from '../../src/world/mirage/dress.ts';
import type { GlbPart } from './kit.ts';
import type { Ground } from './scatter.ts';
import { wallTop } from '../../src/world/mirage/wall.ts';

export const WALL = {
  spans: [[1872, 2595.64 + LAND.terracesFrom + 1.6], [2595.64 + LAND.terracesTo - 1.6, 2595.64 + STATION.tunnelFrom - 2], [STATION.tunnelTo + 3, 930]],
  face: 12.95,
  broad: 20.2,
  foot: 0.75,
  main: { overlap: 0.6, set: [0, 0.7], pitch: [0.1, 0.24], turn: 0.1, cover: 1.06, scale: [0.86, 1.62], stretch: [0.94, 1.1] },
  seams: { every: 9.5, share: 0.8, set: [0.15, 1.5], up: [-1.2, 0.8], scale: [0.95, 1.55], pitch: [0, 0.2], turn: 0.4 },
  crown: { every: 7, share: 0.75, set: [2.2, 5.6], sink: [0.8, 2.4], scale: [0.55, 1.1], pitch: [-0.1, 0.2], turn: 0.7 },
  crags: { step: 13, near: 330, far: 780, rock: 0.42, from: 25, steep: [0.62, 2.6], share: 0.72, scale: [0.9, 2.1], farScale: [1.6, 3.3], sink: 0.34, deep: 0.46, terraces: 56, feel: 4, proud: { reach: 5.5, least: 11, most: 0.05 }, behind: { metres: 30, rise: 3.2 }, cape: { from: 26, along: 60, scale: [0.6, 1.2], share: 0.4 } },
  corner: { sets: [-6.8, 5], past: -5, lean: 0.12, scale: [1, 1.24], tall: 1.05 },
  shore: { every: 3.2, share: 0.85, lateral: [-50, -21], scale: [0.35, 1.1], sink: 0.3 },
  rubble: { every: 11, share: 0.6, set: [0.05, 0.5], sink: [0.35, 0.8], scale: [0.18, 0.42], turn: 3 },
} as const;

interface Stand { readonly name: string; readonly station: number; readonly set: number; readonly y: number; readonly turn: number; readonly pitch: number; readonly scale: number; readonly tall: number }

export function standRocks(track: Track, ground: Ground, parts: readonly GlbPart[], taken: (x: number, z: number, room: number) => boolean): { readonly names: string[]; readonly rows: Float32Array } {
  const random = seededRandom(613), names = [...new Set(parts.map((part) => part.name.replace(/-(near|mid|far)$/, '')))], rows: number[] = [], shapes = new Map(names.map((name) => [name, parts.find((part) => part.name === `${name}-far`)?.position ?? new Float32Array()]));
  const height = (name: string): number => (shapes.get(name) ?? new Float32Array()).reduce((most, value, i) => i % 3 === 1 ? Math.max(most, value) : most, 0);
  const pick = (from: readonly string[]): string => from[Math.floor(random() * from.length)] ?? 'long-a';
  const stand = ({ name, station, set, y, turn, pitch, scale, tall }: Stand): void => {
    const at = frameAlong(track, mod(station, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), shape = shapes.get(name) ?? new Float32Array(), ct = Math.cos(turn), st = Math.sin(turn), cp = Math.cos(pitch), sp = Math.sin(pitch);
    let ahead = -Infinity;
    for (let i = 0; i < shape.length; i += 3) {
      const px = (shape[i] ?? 0) * scale, py = (shape[i + 1] ?? 0) * scale * tall, pz = (shape[i + 2] ?? 0) * scale, leaned = pz * cp + py * sp;
      if (py * cp - pz * sp + y > -0.5) ahead = Math.max(ahead, leaned * ct - px * st + (px * ct) ** 2 / 340);
    }
    const lateral = WALL.face + set + (Number.isFinite(ahead) ? ahead : 0), row = new Array<number>(Object.keys(ROCK_ROW).length).fill(0);
    row[ROCK_ROW.piece] = names.indexOf(name);
    row[ROCK_ROW.x] = at.x + at.nx * lateral;
    row[ROCK_ROW.y] = y + roadLift(mod(station, track.length));
    row[ROCK_ROW.z] = at.z + at.nz * lateral;
    row[ROCK_ROW.yaw] = Math.atan2(-at.nx, -at.nz) + turn;
    row[ROCK_ROW.pitch] = pitch;
    row[ROCK_ROW.scale] = scale;
    row[ROCK_ROW.tall] = tall;
    row[ROCK_ROW.station] = mod(station, track.length);
    row[ROCK_ROW.seed] = random();
    row[ROCK_ROW.wide] = lateral;
    rows.push(...row);
  };
  const { main, seams, crown, rubble } = WALL, sway = (reach: number): number => between(random, -reach, reach), level = (station: number): number => wallTop(mod(station, track.length));
  for (const [from, to] of WALL.spans) {
    let station = from;
    while (station < to) {
      const name = pick(['long-a', 'long-b']), broad = WALL.broad, scale = Math.min(main.scale[1], Math.max(main.scale[0], (level(station) + WALL.foot) * main.cover / height(name))), half = broad * scale / 2;
      const middle = Math.min(Math.max(station + half * main.overlap, from + half * 0.86), to - half * 0.86);
      stand({ name, station: middle, set: between(random, ...main.set), y: -WALL.foot, turn: sway(main.turn), pitch: between(random, ...main.pitch), scale, tall: between(random, ...main.stretch) });
      station += half * 2 * main.overlap;
    }
    for (let at = from + 3; at < to - 3; at += seams.every * between(random, 0.7, 1.3)) if (random() < seams.share) stand({ name: pick(['layer-a', 'round-b', 'layer-a', 'layer-b']), station: at, set: between(random, ...seams.set), y: between(random, ...seams.up), turn: sway(seams.turn), pitch: between(random, ...seams.pitch), scale: between(random, ...seams.scale), tall: 1 });
    for (let at = from + 2; at < to - 2; at += crown.every * between(random, 0.6, 1.4)) if (random() < crown.share) {
      const name = pick(['layer-a', 'layer-b', 'long-a', 'ledge-a', 'layer-b']), scale = between(random, ...crown.scale) * (name === 'ledge-a' ? 1.7 : name === 'long-a' ? 0.42 : 1);
      stand({ name, station: at, set: between(random, ...crown.set), y: level(at) - between(random, ...crown.sink), turn: sway(crown.turn), pitch: between(random, ...crown.pitch), scale, tall: between(random, 0.8, 1.15) });
    }
    for (let at = from + 4; at < to - 4; at += rubble.every * between(random, 0.5, 1.5)) if (random() < rubble.share) stand({ name: pick(['round-a', 'layer-a', 'round-b']), station: at, set: -between(random, ...rubble.set), y: -between(random, ...rubble.sink), turn: sway(rubble.turn), pitch: sway(0.3), scale: between(random, ...rubble.scale), tall: 1 });
  }
  const { corner } = WALL, harbourEnd = WALL.spans[0][0] + corner.past;
  corner.sets.forEach((set, i) => stand({ name: i % 2 ? 'long-b' : 'long-a', station: harbourEnd, set, y: -WALL.foot, turn: -Math.PI / 2 + sway(corner.lean), pitch: corner.lean, scale: between(random, ...corner.scale), tall: corner.tall }));
  const { crags, shore } = WALL, site = harbourSite(track), perch = (name: string, x: number, z: number, scale: number, sink: number): void => {
    if (insideHarbour(site(x, z))) return;
    const { feel } = crags, gx = (ground.height(x + feel, z) - ground.height(x - feel, z)) / (feel * 2), gz = (ground.height(x, z + feel) - ground.height(x, z - feel)) / (feel * 2), row = new Array<number>(Object.keys(ROCK_ROW).length).fill(0), tall = between(random, 0.75, 1.2);
    row[ROCK_ROW.piece] = names.indexOf(name);
    row[ROCK_ROW.x] = x;
    row[ROCK_ROW.y] = ground.height(x, z) - height(name) * scale * tall * sink;
    row[ROCK_ROW.z] = z;
    row[ROCK_ROW.yaw] = Math.atan2(-gx, -gz) + sway(0.5);
    row[ROCK_ROW.pitch] = between(random, 0.05, 0.35);
    row[ROCK_ROW.scale] = scale;
    row[ROCK_ROW.tall] = tall;
    row[ROCK_ROW.station] = ground.at('station', x, z);
    row[ROCK_ROW.seed] = random();
    row[ROCK_ROW.wide] = ground.at('lateral', x, z);
    rows.push(...row);
  };
  const proud = (x: number, z: number, scale: number): number => {
    const reach = Math.max(crags.proud.least, scale * crags.proud.reach), ring = Array.from({ length: 8 }, (_, k) => ground.height(x + Math.cos(k * Math.PI / 4) * reach, z + Math.sin(k * Math.PI / 4) * reach));
    return (ground.height(x, z) - ring.reduce((sum, height) => sum + height, 0) / ring.length) / reach;
  };
  const hillBehind = (x: number, z: number): number => {
    const { feel, behind } = crags, gx = ground.height(x + feel, z) - ground.height(x - feel, z), gz = ground.height(x, z + feel) - ground.height(x, z - feel), slope = Math.max(Math.hypot(gx, gz), 0.0001);
    return ground.height(x + gx / slope * behind.metres, z + gz / slope * behind.metres) - ground.height(x, z);
  };
  for (let z = -crags.far; z < crags.far; z += crags.step) for (let x = -crags.far; x < crags.far; x += crags.step) {
    const px = x + sway(crags.step / 2), pz = z + sway(crags.step / 2), luck = random(), size = random(), lateral = ground.at('lateral', px, pz), away = Math.abs(lateral), station = ground.at('station', px, pz), cape = inHeadland(station) && away < LAND.flankReach + 60, far = away > crags.near;
    const [least, most] = cape ? crags.cape.scale : far ? crags.farScale : crags.scale, scale = lerp(least, most, size), along = Math.min(station - STATION.tunnelFrom, STATION.tunnelTo - station);
    if (away > crags.far || (cape ? away < crags.cape.from || along < crags.cape.along : lateral < (terraced(station) ? crags.terraces : crags.from)) || ground.height(px, pz) < LAND.seaLevel - 2.5 || taken(px, pz, 5)) continue;
    const steep = Math.hypot(ground.height(px + 5, pz) - ground.height(px - 5, pz), ground.height(px, pz + 5) - ground.height(px, pz - 5)) / 10;
    if (steep < crags.steep[0] || steep > crags.steep[1] || ground.mask(px, pz, 0) < crags.rock || luck > crags.share * (cape ? crags.cape.share : far ? 0.4 : 1) || proud(px, pz, scale) > crags.proud.most || hillBehind(px, pz) < scale * crags.behind.rise) continue;
    perch(pick(['layer-a', 'layer-b', 'ledge-a', 'long-a', 'long-b', 'round-b']), px, pz, scale, far ? crags.deep : crags.sink);
  }
  for (const [from, to] of WALL.spans) for (let at = from; at < to; at += shore.every) {
    const frame = frameAlong(track, mod(at, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), lateral = between(random, ...shore.lateral), x = frame.x + frame.nx * lateral, z = frame.z + frame.nz * lateral;
    if (random() < shore.share && ground.height(x, z) > LAND.seaLevel - 5) perch(pick(['round-a', 'round-b', 'layer-a', 'layer-b']), x, z, between(random, ...shore.scale), shore.sink);
  }
  return { names, rows: Float32Array.from(rows) };
}
