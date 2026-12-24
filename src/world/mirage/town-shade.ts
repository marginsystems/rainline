import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { HOUSE_ROW, type Dress } from './dress.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { DAY, DUSK } from './sky.ts';

type Triple = readonly [number, number, number];

export const TOWN_SHADE = {
  metres: 1.25, margin: 12, low: -24, tall: 180, soft: 1.3, out: 1.9, most: 0.94, levels: 255,
  clouds: { waves: [0.043, 0.029, 0.037, 0.021], bends: [1.7, 1.9], shift: 0.9, from: -0.42, to: 0.18, dark: 0.7 },
} as const;

const { clouds } = TOWN_SHADE, slant = [DAY.sun[0] / DAY.sun[1], DAY.sun[2] / DAY.sun[1]] as const;

export function cloudShade(x: number, y: number, z: number): number {
  const { waves: [a, b, c, d], bends, shift, from, to, dark } = clouds, u = x - y * slant[0], w = z - y * slant[1], wave = Math.sin(u * a + Math.sin(w * b) * bends[0]) * Math.sin(w * c + shift + Math.sin(u * d) * bends[1]);
  return 1 - dark * (1 - smoothstep(from, to, wave));
}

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

export function packTops(day: Float32Array, dusk: Float32Array): Uint8Array<ArrayBuffer> {
  const { low, tall, levels } = TOWN_SHADE, packed = new Uint8Array(day.length * 2), level = (top = -Infinity): number => Math.round(Math.min(1, Math.max(0, (top - low) / tall)) * levels);
  for (let at = 0; at < day.length; at++) {
    packed[at * 2] = level(day[at]);
    packed[at * 2 + 1] = level(dusk[at]);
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
  const texture = new THREE.DataTexture(packTops(shadeTops(heights, grid, DAY.sun), shadeTops(heights, grid, DUSK.sun)), grid.wide, grid.deep, THREE.RGFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { tTownShade: { value: texture }, uTownShade: { value: new THREE.Vector4(grid.x, grid.z, 1 / (grid.wide * grid.metres), 1 / (grid.deep * grid.metres)) } };
}

export const TOWN_SHADE_GLSL = {
  pars: 'uniform sampler2D tTownShade;\nuniform vec4 uTownShade;',
  lit: `vec3 townStand = vMirage + probeRise * ${n(TOWN_SHADE.out)};
vec2 townShaded = texture2D(tTownShade, (townStand.xz - uTownShade.xy) * uTownShade.zw).rg * ${n(TOWN_SHADE.tall)} + ${n(TOWN_SHADE.low)};
vec2 townDrift = vMirage.xz - vMirage.y * ${v(slant.map((by) => +by.toFixed(4)))};
float townVeil = sin(townDrift.x * ${n(clouds.waves[0])} + sin(townDrift.y * ${n(clouds.waves[1])}) * ${n(clouds.bends[0])}) * sin(townDrift.y * ${n(clouds.waves[2])} + ${n(clouds.shift)} + sin(townDrift.x * ${n(clouds.waves[3])}) * ${n(clouds.bends[1])});
float townCast = 1.0 - ${n(TOWN_SHADE.most)} * (1.0 - smoothstep(${n(-TOWN_SHADE.soft)}, ${n(TOWN_SHADE.soft)}, townStand.y - mix(townShaded.r, townShaded.g, uDusk))) * (1.0 - probeCast) * (1.0 - uTurn);
townCast *= 1.0 - ${n(clouds.dark)} * (1.0 - smoothstep(${n(clouds.from)}, ${n(clouds.to)}, townVeil)) * (1.0 - uTurn);
reflectedLight.directDiffuse *= townCast;
reflectedLight.directSpecular *= townCast;`,
} as const;
