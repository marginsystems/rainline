import * as THREE from 'three';
import { lerp, mod } from '../../../sim/math.ts';
import { roadLift } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { seededRandom } from '../random.ts';
import { tiledTexture } from '../surfaces.ts';
import { FACADE } from './facade.ts';
import { lampSplit } from './facade-light.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import type { Part } from './parts.ts';
import { SHOPS } from './shop-list.ts';
import { Solid, type Triple } from './solid.ts';
import { standAt, type Stand } from './tower.ts';
import { wallTop } from './wall.ts';

export const RETAINING = {
  from: 655, to: 931, bay: 6.25,
  face: 13.62, back: 14.55, promenade: [14.25, 23.5],
  opening: 4.9, spring: 2.72, rise: 1.45, rounds: 8,
  rows: { foot: 3, over: 6, back: 4 }, columns: 4,
  above: 0.25, coping: { height: 0.3, out: 0.12, wide: 0.6 },
  ring: { wide: 0.42, out: 0.07 },
  shares: { shop: 0.34, shutter: 0.58, door: 0.74 },
  rail: { height: 1.05, every: 2.08, bars: [0.36, 0.7, 1.05] },
  lamp: { every: 2, y: 3.5, size: [0.2, 0.3, 0.13], candela: 34, colour: [3.2, 2.2, 1.25] },
  tile: 2.1,
  board: { half: 1.3, shape: 6.4, low: 3.36, border: 0.1 },
  leaf: { across: 0.78, size: [1.5, 2.7, 0.1], panels: [0.55, 1.45, 2.25], panel: [1.16, 0.62, 0.05] },
  jamb: { across: 1.66, size: [0.24, 2.9, 0.24] },
  lintel: { y: 2.95, size: [3.56, 0.3, 0.3] },
  pier: { wide: 0.74, deep: 0.22, foot: [0.92, 0.8, 0.34], cap: [0.92, 0.24, 0.32] },
  pipe: { across: 0.52, wide: 0.11, colour: [0.2, 0.15, 0.11] },
  tint: [0.82, 0.8, 0.77],
  bleach: 0.8,
  grey: [1, 0.965, 0.905],
  split: { plain: 0.66, lamp: [0.09, 0.62], glow: [1.08, 1.02, 0.95], low: [0.6, 0.75, 0.92], high: [0.46, 0.63, 0.86], climb: [3, 12] },
  wash: [0.24, 0.2, 0.155],
  pool: [0.44, 0.36, 0.27],
  iron: [0.045, 0.047, 0.05],
  door: [[0.12, 0.07, 0.04], [0.06, 0.1, 0.08], [0.16, 0.15, 0.14]],
  stone: [0.42, 0.4, 0.36],
  drain: [0.1, 0.095, 0.09],
} as const;

type Fill = 'shop' | 'shutter' | 'door' | 'blind';

export interface ArchFill {
  readonly from: number;
  readonly to: number;
  readonly fill: Fill;
  readonly seed: number;
}

export function planArches(): ArchFill[] {
  const random = seededRandom(913), { from, to, bay, shares } = RETAINING, count = Math.floor((to - from) / bay), wide = (to - from) / count;
  return Array.from({ length: count }, (_, i) => {
    const pick = random(), fill: Fill = pick < shares.shop ? 'shop' : pick < shares.shutter ? 'shutter' : pick < shares.door ? 'door' : 'blind', shut = fill === 'shutter';
    const place = random() * 0.98;
    return { from: from + i * wide, to: from + (i + 1) * wide, fill, seed: ((Math.floor(random() * 12) + (shut ? 0.01 + place * 0.11 : 0.15 + place * 0.83)) / 13.7) };
  });
}

export function archTop(across: number): number {
  const { opening, spring, rise } = RETAINING, half = opening / 2, radius = (half * half + rise * rise) / (2 * rise), reach = Math.min(Math.abs(across), half);
  return spring + rise - radius + Math.sqrt(Math.max(radius * radius - reach * reach, 0));
}

const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

export function placeAt(track: Track, station: number, lateral: number, y: number): Triple {
  const at = frameAlong(track, mod(station, track.length), frame);
  return [at.x + at.nx * lateral, y + roadLift(mod(station, track.length)), at.z + at.nz * lateral];
}

export function standBeside(track: Track, station: number, lateral: number): { readonly stand: Stand; readonly yaw: number; readonly lift: number } {
  const at = frameAlong(track, mod(station, track.length), frame), yaw = Math.atan2(-at.nx, -at.nz);
  return { stand: standAt(at.x + at.nx * lateral, at.z + at.nz * lateral, yaw), yaw, lift: roadLift(mod(station, track.length)) };
}

export interface RetainingPlan {
  readonly stone: Solid;
  readonly fronts: { readonly corners: Triple[]; readonly index: number; readonly open: boolean }[];
  readonly lamps: Part[];
  readonly parts: Part[];
  readonly iron: Part[];
}

export function planRetaining(track: Track, walls: Solid): RetainingPlan {
  const { face, back, opening, spring, rounds, rows, columns, above, coping, ring, lamp, rail, promenade, iron, stone: paint, door, board, leaf, jamb, lintel, pier: post, pipe } = RETAINING, stone = new Solid(), plan: RetainingPlan = { stone, fronts: [], lamps: [], parts: [], iron: [] };
  const at = (station: number, lateral: number, y: number): Triple => placeAt(track, station, lateral, y), top = (station: number): number => wallTop(station) + above;
  const wall = (from: number, to: number, low: (station: number) => number, high: (station: number) => number, lateral: number, rows: number): void => {
    const level = (station: number, row: number): number => lerp(low(station), high(station), row / rows);
    for (let row = 0; row < rows; row++) {
      const [a, b, c, d] = [level(to, row), level(to, row + 1), level(from, row + 1), level(from, row)];
      stone.face([at(to, lateral, a), at(to, lateral, b), at(from, lateral, c), at(from, lateral, d)], [[to, a], [to, b], [from, c], [from, d]]);
    }
  };
  const ground = (): number => 0, springing = (): number => spring;
  planArches().forEach((arch, i) => {
    const middle = (arch.from + arch.to) / 2, left = middle - opening / 2, right = middle + opening / 2, curve = (station: number): number => archTop(station - middle);
    for (const [near, far] of [[arch.from, left], [right, arch.to]] as const) {
      wall(near, far, ground, springing, face, rows.foot);
      wall(near, far, springing, top, face, rows.over);
    }
    for (let k = 0; k < rounds; k++) {
      const a = left + opening * k / rounds, b = left + opening * (k + 1) / rounds, out = face - ring.out, over = (station: number): number => curve(station) + ring.wide;
      wall(a, b, curve, top, face, rows.over);
      stone.face([at(a, face, curve(a)), at(b, face, curve(b)), at(b, back, curve(b)), at(a, back, curve(a))], [[a, 0], [b, 0], [b, back - face], [a, back - face]]);
      stone.face([at(b, out, curve(b)), at(b, out, over(b)), at(a, out, over(a)), at(a, out, curve(a))], [[b, 0.3], [b, 0.3 + ring.wide], [a, 0.3 + ring.wide], [a, 0.3]], { colour: [1.1, 1.08, 1.04] });
      stone.face([at(b, out, over(b)), at(b, face, over(b)), at(a, face, over(a)), at(a, out, over(a))], [[b, 0], [b, ring.out], [a, ring.out], [a, 0]]);
    }
    stone.face([at(left, face, 0), at(left, face, spring), at(left, back, spring), at(left, back, 0)], [[0, 0], [0, spring], [back - face, spring], [back - face, 0]]);
    stone.face([at(right, back, 0), at(right, back, spring), at(right, face, spring), at(right, face, 0)], [[0, 0], [0, spring], [back - face, spring], [back - face, 0]]);
    const crown = spring + RETAINING.rise + 0.05, { stand, lift } = standBeside(track, middle, back);
    if (arch.fill === 'shop' || arch.fill === 'shutter') {
      const which = (i * 7 + 3) % SHOPS.length, uv = (share: number, y: number): readonly [number, number] => [(i * 2 + share) * FACADE.shopBay, y], half = opening / 2;
      walls.face([at(right, back, 0), at(right, back, crown), at(left, back, crown), at(left, back, 0)], [uv(0, 0), uv(0, crown), uv(1, crown), uv(1, 0)], { tag: [arch.seed, FACADE.shopStyle + which, arch.fill === 'shutter' ? FACADE.nearTag : FACADE.shopHeight, 0], colour: [0.3, 0.27, 0.23] });
      const wide = half * board.half, high = wide * 2 / board.shape, { low } = board;
      plan.fronts.push({ index: which, open: arch.fill === 'shop', corners: [at(middle - wide, back - 0.1, low), at(middle + wide, back - 0.1, low), at(middle + wide, back - 0.1, low + high), at(middle - wide, back - 0.1, low + high)] });
      plan.parts.push(stand.part(0, 0.04, lift + low + high / 2, [wide * 2 + board.border, high + board.border, 0.1], iron, { near: true }));
    } else {
      for (let k = 0; k < columns; k++) wall(left + opening * k / columns, left + opening * (k + 1) / columns, ground, () => crown, back, rows.back);
      if (arch.fill === 'door') {
        const wood = door[i % door.length] ?? door[0];
        for (const side of [-1, 1]) {
          plan.parts.push(stand.part(side * leaf.across, 0.1, lift + leaf.size[1] / 2, leaf.size, wood, { near: true }));
          for (const y of leaf.panels) plan.parts.push(stand.part(side * leaf.across, 0.16, lift + y, leaf.panel, wood, { near: true }));
          plan.parts.push(stand.part(side * jamb.across, 0.12, lift + jamb.size[1] / 2, jamb.size, paint, { near: true }));
        }
        plan.parts.push(stand.part(0, 0.12, lift + lintel.y, lintel.size, paint, { near: true }));
      }
    }
    const pier = standBeside(track, arch.from, face), high = top(arch.from);
    plan.parts.push(pier.stand.part(0, 0.11, pier.lift + high / 2, [post.wide, high, post.deep], paint, { near: true, courses: true }), pier.stand.part(0, 0.17, pier.lift + post.foot[1] / 2, post.foot, paint, { near: true }), pier.stand.part(0, 0.16, pier.lift + spring, post.cap, paint, { near: true }));
    if (i % lamp.every === 0) {
      plan.lamps.push(pier.stand.part(0, 0.36, pier.lift + lamp.y, lamp.size, [1, 1, 1]));
      plan.iron.push(pier.stand.part(0, 0.28, pier.lift + lamp.y + 0.18, [0.26, 0.06, 0.34], iron, { near: true }), pier.stand.part(0, 0.36, pier.lift + lamp.y - 0.18, [0.24, 0.04, 0.17], iron, { near: true }));
    } else plan.iron.push(pier.stand.part(pipe.across, 0.1, pier.lift + high / 2, [pipe.wide, high, pipe.wide], pipe.colour, { near: true }));
  });
  for (let station: number = RETAINING.from; station < RETAINING.to - 1; station += rail.every) {
    const next = Math.min(station + rail.every, RETAINING.to), a = at(station, face, top(station)), b = at(next, face, top(next)), mid = standBeside(track, (station + next) / 2, face), long = Math.hypot(b[0] - a[0], b[2] - a[2]), high = (a[1] + b[1]) / 2, pitch = Math.atan2(b[1] - a[1], long);
    plan.parts.push(mid.stand.part(0, coping.out - coping.wide / 2, high + coping.height / 2, [long + 0.03, coping.height, coping.wide], paint, { near: true, lean: pitch }));
    for (const bar of rail.bars) plan.iron.push(mid.stand.part(0, -0.2, high + coping.height + bar, [long + 0.02, 0.045, 0.045], iron, { near: true, lean: pitch }));
    plan.iron.push(standBeside(track, station, face).stand.part(0, -0.2, a[1] + coping.height + rail.height / 2, [0.05, rail.height, 0.05], iron, { near: true }));
    stone.face([at(next, promenade[0], top(next) + 0.1), at(next, promenade[1], top(next) + 0.1), at(station, promenade[1], top(station) + 0.1), at(station, promenade[0], top(station) + 0.1)], [[next, 0], [next, 9], [station, 9], [station, 0]]);
  }
  const end = RETAINING.to, high = top(end) + coping.height;
  stone.face([at(end, face, 0), at(end, face, high), at(end, promenade[1], high), at(end, promenade[1], 0)], [[0, 0], [0, high], [promenade[1] - face, high], [promenade[1] - face, 0]]);
  return plan;
}

export function retainingMaterial(shared: MirageUniforms): THREE.MeshStandardMaterial {
  const { tile, tint, wash, pool, lamp, from, to, bay, bleach, grey, split } = RETAINING, wide = (to - from) / Math.floor((to - from) / bay) * lamp.every;
  const map = tiledTexture('mirage/city/blocks-colour.webp', true, 1 / tile, 1 / tile), normalMap = tiledTexture('mirage/city/blocks-normal.webp', false, 1 / tile, 1 / tile);
  return finish(new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(1.1, 1.1), color: new THREE.Color().setRGB(...tint), vertexColors: true, roughness: 0.94, side: THREE.DoubleSide }), shared, 'retaining', {
    world: 'night', baked: true, lit: lampSplit(split),
    vertex: { declare: 'varying vec2 vWall;', body: 'vWall = uv;' }, declare: 'varying vec2 vWall;',
    fragment: `float damp = texture2D(map, vec2(vWall.x * 0.083, vWall.y * 0.017)).g, blotch = texture2D(map, vWall * 0.061 + 0.3).g;
diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVector(grey)} * dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), ${glslNumber(bleach)});
diffuseColor.rgb *= (0.5 + 0.7 * blotch) * mix(1.0, 0.6, smoothstep(0.36, 0.62, damp));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.52, 0.42), 1.0 - smoothstep(0.1, 1.3, vWall.y + damp));
float lampGap = (fract((vWall.x - ${glslNumber(from)}) / ${glslNumber(wide)} + 0.5) - 0.5) * ${glslNumber(wide)}, lampDrop = vWall.y - ${glslNumber(lamp.y - 0.7)};
totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(pool)} * exp(-lampGap * lampGap * 0.42 - lampDrop * lampDrop * (lampDrop > 0.0 ? 0.55 : 0.22)) * mix(1.0, 0.45, uBaked);
totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(wash)} * exp(-max(vMirage.y - 2.0, 0.0) * 0.13) * (1.0 - uBaked);`,
  });
}
