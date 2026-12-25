import { clamp } from '../../sim/math.ts';
import type { GlbPart } from './kit.ts';

export const TOWN_ROOFS = { was: 16.5, pitch: 26, wider: 1.8, near: 0.42, above: 0.45, thick: 0.02, reach: 0.72, flat: 0.5 } as const;

type Pair = readonly [number, number];
export type RoofForm = 'gable-x' | 'gable-z' | 'hip' | 'shed';

export interface RoofedVolume {
  readonly x: Pair;
  readonly z: Pair;
  readonly top: number;
  readonly form: RoofForm;
  readonly free: { readonly low: Pair; readonly high: Pair };
}

const EVERY = { low: [1, 1], high: [1, 1] } as const, volume = (x: Pair, z: Pair, top: number, form: RoofForm, free: RoofedVolume['free'] = EVERY): RoofedVolume => ({ x, z, top, form, free });

export const ROOFED: Readonly<Record<string, readonly RoofedVolume[]>> = {
  'house-00': [volume([-3.3, 3.3], [-4.3, 4.3], 15.5, 'gable-z')],
  'house-01': [volume([-6.3, 6.3], [-4.4, 4.4], 9.3, 'hip')],
  'house-02': [volume([-3.2, 0.4], [-3.9, -0.6], 15.15, 'gable-x')],
  'house-03': [volume([-5.2, 1.6], [-4.6, 4.2], 12.4, 'gable-x'), volume([1.6, 5.4], [-2.4, 3.6], 6.2, 'shed', { low: [0, 1], high: [1, 1] })],
  'house-04': [volume([-3.05, 3.05], [-3.1, 3.1], 15.5, 'hip')],
  'house-05': [volume([-6.5, 6.5], [-3.9, 3.9], 12.4, 'gable-x')],
  'house-07': [volume([-5.6, 0], [-4.4, 4], 15.5, 'gable-z'), volume([0, 5.2], [-4, 4.5], 12.4, 'gable-z', { low: [0, 1], high: [1, 1] })],
  'house-08': [volume([-6.2, 2.4], [-5.4, 5], 8.9, 'gable-z', { low: [1, 1], high: [0, 1] })],
  'house-10': [volume([-5.2, 4.1], [-4.3, 4.3], 12.4, 'hip')],
  'house-12': [volume([-4.3, 3.1], [-3.6, 3.6], 9.3, 'gable-x')],
  'house-14': [volume([-1.3, 1.7], [-1.5, 1.7], 16.05, 'hip'), volume([-4.4, 4.4], [-4.3, 4.3], 12.4, 'gable-x')],
};

const slope = (degrees: number): number => Math.tan(degrees * Math.PI / 180);
export const LIFT = slope(TOWN_ROOFS.pitch) - slope(TOWN_ROOFS.was);

function runOf({ x: [x0, x1], z: [z0, z1], form }: RoofedVolume, x: number, z: number): { readonly run: number; readonly way: Pair } {
  const sides: readonly (readonly [number, number, number])[] = form === 'gable-z' ? [[x - x0, 1, 0], [x1 - x, -1, 0]] : form === 'gable-x' ? [[z - z0, 0, 1], [z1 - z, 0, -1]] : [[x - x0, 1, 0], [x1 - x, -1, 0], [z - z0, 0, 1], [z1 - z, 0, -1]];
  const [run, alongX, alongZ] = sides.reduce((best, side) => (side[0] < best[0] ? side : best));
  return { run, way: [alongX, alongZ] };
}

const outside = (value: number, [low, high]: Pair, [freeLow, freeHigh]: Pair): number => (value < low ? (value - low) * freeLow : value > high ? (value - high) * freeHigh : 0);

export interface RoofPoint {
  readonly place: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
}

export function raiseRoof(name: string, { place: [x, y, z], normal: [nx, ny, nz] }: RoofPoint): RoofPoint {
  const { was, wider, near, above, thick, reach, flat } = TOWN_ROOFS, before = slope(was);
  for (const body of ROOFED[name] ?? []) {
    const { top, form, free } = body, ox = outside(x, body.x, [free.low[0], free.high[0]]), oz = outside(z, body.z, [free.low[1], free.high[1]]), over = Math.max(Math.abs(ox), Math.abs(oz)), within = x > body.x[0] - reach && x < body.x[1] + reach && z > body.z[0] - reach && z < body.z[1] + reach;
    if (!within || y < top - near) continue;
    if (over > thick) {
      if (y > top + above) continue;
      const verge = form === 'gable-z' && Math.abs(oz) > thick || form === 'gable-x' && Math.abs(ox) > thick, eave = form === 'gable-z' ? Math.abs(ox) : form === 'gable-x' ? Math.abs(oz) : over, rise = form === 'shed' ? 0 : LIFT;
      if (eave > thick || !verge) {
        const place = [x + ox * (wider - 1), y - eave * ((before + rise) * wider - before), z + oz * (wider - 1)] as const;
        return { place, normal: tilted([nx, ny, nz], form === 'shed' ? 0 : LIFT, runOf(body, x, z).way, flat) };
      }
    }
    if (form === 'shed') continue;
    const { run, way } = runOf(body, clamp(x, ...body.x), clamp(z, ...body.z)), high = run * before;
    if (high < thick || y < top - thick) continue;
    const share = clamp((y - top) / high, 0, 1), beyond = [x + ox * (wider - 1), y + share * run * LIFT, z + oz * (wider - 1)] as const;
    return { place: beyond, normal: tilted([nx, ny, nz], LIFT, way, flat) };
  }
  return { place: [x, y, z], normal: [nx, ny, nz] };
}

function tilted([nx, ny, nz]: readonly [number, number, number], lift: number, [alongX, alongZ]: Pair, flat: number): readonly [number, number, number] {
  if (Math.abs(ny) < flat) return [nx, ny, nz];
  const x = nx - lift * alongX * ny, z = nz - lift * alongZ * ny, long = Math.hypot(x, ny, z);
  return [x / long, ny / long, z / long];
}

export function raiseRoofs(part: GlbPart): GlbPart {
  const name = part.name.replace(/-(near|far)$/, ''), position = Float32Array.from(part.position), normal = Float32Array.from(part.normal);
  for (let at = 0; at < position.length; at += 3) {
    const three = (from: Float32Array): readonly [number, number, number] => [from[at] ?? 0, from[at + 1] ?? 0, from[at + 2] ?? 0], raised = raiseRoof(name, { place: three(part.position), normal: three(part.normal) });
    position.set(raised.place, at);
    normal.set(raised.normal, at);
  }
  return { ...part, position, normal };
}
