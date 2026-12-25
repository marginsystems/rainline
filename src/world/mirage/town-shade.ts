import * as THREE from 'three';
import { HOUSE_ROW, type Dress } from './dress.ts';
import { glslNumber as n } from './glsl.ts';
import { DAY, DUSK } from './sky.ts';

type Triple = readonly [number, number, number];

export const TOWN_SHADE = {
  metres: 1.25, margin: 12, low: -24, tall: 180, soft: 1.3, out: 1.9, most: 0.94, levels: 255,
  around: { reach: 5, ahead: 5, high: [0, 9], dark: 0.55 },
} as const;

export interface ShadeGrid {
  readonly wide: number;
  readonly deep: number;
  readonly metres: number;
  readonly x: number;
  readonly z: number;
}

export function gridAround(places: readonly (readonly [number, number])[]): ShadeGrid {
  const { metres, margin } = TOWN_SHADE, xs = places.map(([x]) => x), zs = places.map(([, z]) => z), least = (values: readonly number[]): number => values.reduce((a, b) => Math.min(a, b), Infinity), most = (values: readonly number[]): number => values.reduce((a, b) => Math.max(a, b), -Infinity);
  if (places.length === 0) return { wide: 1, deep: 1, metres, x: 0, z: 0 };
  const x = least(xs) - margin, z = least(zs) - margin;
  return { wide: Math.ceil((most(xs) + margin - x) / metres), deep: Math.ceil((most(zs) + margin - z) / metres), metres, x, z };
}

export function raise(heights: Float32Array, grid: ShadeGrid, corners: readonly [Triple, Triple, Triple]): void {
  const place = ([x, y, z]: Triple): Triple => [(x - grid.x) / grid.metres - 0.5, y, (z - grid.z) / grid.metres - 0.5], a = place(corners[0]), b = place(corners[1]), c = place(corners[2]), area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
  if (Math.abs(area) < 1e-6) return;
  const from = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), until = Math.min(grid.wide - 1, Math.floor(Math.max(a[0], b[0], c[0]))), near = Math.max(0, Math.ceil(Math.min(a[2], b[2], c[2]))), far = Math.min(grid.deep - 1, Math.floor(Math.max(a[2], b[2], c[2])));
  for (let row = near; row <= far; row++) for (let column = from; column <= until; column++) {
    const u = ((column - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (row - a[2])) / area, v = ((b[0] - a[0]) * (row - a[2]) - (column - a[0]) * (b[2] - a[2])) / area;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const at = row * grid.wide + column, high = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v;
    if (high > (heights[at] ?? Infinity)) heights[at] = high;
  }
}

export function shadeTops(heights: Float32Array, { wide, deep, metres }: ShadeGrid, [x, y, z]: Triple): Float32Array {
  const alongZ = Math.abs(z) > Math.abs(x), long = alongZ ? deep : wide, across = alongZ ? wide : deep, lead = alongZ ? z : x, slope = (alongZ ? x : z) / Math.abs(lead), fall = metres * y / Math.abs(lead);
  const tops = new Float32Array(heights.length), base = Math.max(0, Math.ceil(-slope * long)), carried = new Float32Array(across + Math.ceil(Math.abs(slope) * long) + 2).fill(-Infinity);
  for (let step = 0; step < long; step++) {
    const row = lead > 0 ? long - 1 - step : step, shift = Math.round(slope * step) + base;
    for (let k = 0; k < across; k++) {
      const at = alongZ ? row * wide + k : k * wide + row, shade = (carried[k + shift] ?? -Infinity) - fall, own = heights[at] ?? -Infinity;
      tops[at] = shade;
      carried[k + shift] = own > shade ? own : shade;
    }
  }
  return tops;
}

export interface RoofsAround {
  readonly top: Float32Array;
  readonly share: Float32Array;
}

export function roofsAround(heights: Float32Array, { wide, deep, metres }: ShadeGrid): RoofsAround {
  const { low, around } = TOWN_SHADE, reach = Math.round(around.reach / metres), cells = (reach * 2 + 1) ** 2, top = new Float32Array(heights.length).fill(low), share = new Float32Array(heights.length), roofs = new Float64Array(wide), sums = new Float64Array(wide);
  const pass = (row: number, by: number): void => {
    if (row < 0 || row >= deep) return;
    for (let column = 0; column < wide; column++) {
      const height = heights[row * wide + column] ?? -Infinity;
      if (height === -Infinity) continue;
      roofs[column] = (roofs[column] ?? 0) + by;
      sums[column] = (sums[column] ?? 0) + by * (Math.max(height, low) - low);
    }
  };
  for (let row = -reach; row < deep; row++) {
    pass(row + reach, 1);
    pass(row - reach - 1, -1);
    if (row < 0) continue;
    let count = 0, sum = 0;
    for (let column = -reach; column < wide; column++) {
      const next = column + reach, last = column - reach - 1;
      count += (next < wide ? roofs[next] ?? 0 : 0) - (last >= 0 ? roofs[last] ?? 0 : 0);
      sum += (next < wide ? sums[next] ?? 0 : 0) - (last >= 0 ? sums[last] ?? 0 : 0);
      if (column < 0 || count === 0) continue;
      top[row * wide + column] = low + sum / count;
      share[row * wide + column] = count / cells;
    }
  }
  return { top, share };
}

export function packTops(day: Float32Array, dusk: Float32Array, { top: around, share }: RoofsAround): Uint8Array<ArrayBuffer> {
  const { low, tall, levels } = TOWN_SHADE, packed = new Uint8Array(day.length * 4), part = (value: number): number => (value > 0 ? Math.round(Math.min(1, value) * levels) : 0), level = (top = -Infinity): number => part((top - low) / tall);
  for (let at = 0; at < day.length; at++) {
    packed[at * 4] = level(day[at]);
    packed[at * 4 + 1] = level(dusk[at]);
    packed[at * 4 + 2] = level(around[at]);
    packed[at * 4 + 3] = part(share[at] ?? 0);
  }
  return packed;
}

export interface TownShade {
  readonly tTownShade: THREE.IUniform<THREE.Texture>;
  readonly uTownShade: THREE.IUniform<THREE.Vector4>;
}

export function townShade(dress: Dress, shapes: readonly (THREE.BufferGeometry | undefined)[]): TownShade {
  const { houses } = dress, row = Object.keys(HOUSE_ROW).length, count = houses.length / row, read = (at: number, field: keyof typeof HOUSE_ROW): number => houses[at * row + HOUSE_ROW[field]] ?? 0;
  const grid = gridAround(Array.from({ length: count }, (_, at): [number, number] => [read(at, 'x'), read(at, 'z')])), heights = new Float32Array(grid.wide * grid.deep).fill(-Infinity);
  for (let at = 0; at < count; at++) {
    const shape = shapes[read(at, 'piece')], index = shape?.getIndex(), position = shape?.getAttribute('position');
    if (!index || !position) continue;
    const cos = Math.cos(read(at, 'yaw')), sin = Math.sin(read(at, 'yaw')), x = read(at, 'x'), y = read(at, 'y'), z = read(at, 'z');
    const corner = (i: number): Triple => { const v = index.getX(i), px = position.getX(v), pz = position.getZ(v); return [x + px * cos + pz * sin, y + position.getY(v), z - px * sin + pz * cos]; };
    for (let i = 0; i < index.count; i += 3) raise(heights, grid, [corner(i), corner(i + 1), corner(i + 2)]);
  }
  const texture = new THREE.DataTexture(packTops(shadeTops(heights, grid, DAY.sun), shadeTops(heights, grid, DUSK.sun), roofsAround(heights, grid)), grid.wide, grid.deep);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { tTownShade: { value: texture }, uTownShade: { value: new THREE.Vector4(grid.x, grid.z, 1 / (grid.wide * grid.metres), 1 / (grid.deep * grid.metres)) } };
}

export const TOWN_SHADE_GLSL = {
  pars: 'uniform sampler2D tTownShade;\nuniform vec4 uTownShade;',
  lit: `vec3 townStand = vMirage + probeRise * ${n(TOWN_SHADE.out)};
vec2 townShaded = texture2D(tTownShade, (townStand.xz - uTownShade.xy) * uTownShade.zw).rg * ${n(TOWN_SHADE.tall)} + ${n(TOWN_SHADE.low)};
float townCast = 1.0 - ${n(TOWN_SHADE.most)} * (1.0 - smoothstep(${n(-TOWN_SHADE.soft)}, ${n(TOWN_SHADE.soft)}, townStand.y - mix(townShaded.r, townShaded.g, uDusk))) * (1.0 - probeCast) * (1.0 - uTurn);
vec2 townRoofs = texture2D(tTownShade, (vMirage.xz + probeRise.xz * ${n(TOWN_SHADE.around.ahead)} - uTownShade.xy) * uTownShade.zw).ba;
float townHemmed = townRoofs.y * smoothstep(${TOWN_SHADE.around.high.map(n).join(', ')}, townRoofs.x * ${n(TOWN_SHADE.tall)} + ${n(TOWN_SHADE.low)} - vMirage.y) * (1.0 - uTurn);
reflectedLight.directDiffuse *= townCast;
reflectedLight.directSpecular *= townCast;`,
} as const;
