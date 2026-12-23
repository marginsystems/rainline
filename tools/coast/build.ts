import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clamp, smoothstep } from '../../sim/math.ts';
import { MIRAGE_COAST, STATION } from '../../sim/mirage/course.ts';
import { buildTrack } from '../../sim/track.ts';
import { inHeadland, LAND, terraced } from '../../src/world/mirage/ground-plan.ts';
import type { LandNote } from '../../src/world/mirage/land.ts';
import { WATER } from '../../src/world/mirage/water.ts';
import { bankTop, walled } from '../../src/world/mirage/wall.ts';
import { MASK } from './build-note.ts';
import { GRID, shapeLand, townShare, type Land } from './land.ts';
import { gradientNoise, rolling } from '../../src/world/mirage/field-noise.ts';
import { writePack } from './pack.ts';
import { writePng } from './png.ts';
import { adaptiveMesh } from './rtin.ts';

export const MESH = {
  near: 0.05, perMetre: 0.0042, freeMetres: 30, deep: LAND.seaLevel - 5,
  underRoad: 12, portalRise: 5, portalMetres: 4.5, portalLateral: 17,
  shelf: 22, side: { reach: 62, open: 60, terrace: 17.4 / 48.5 },
  cut: { lateral: 62, from: STATION.tunnelTo + 14, to: STATION.funnelFrom + 44 },
} as const;

export const SOFTEN = { cells: 7, from: [60, 240], share: 0.72, tall: 0.86, tallFrom: [120, 420], cape: 0.88, bank: { from: 20, slope: 0.66, until: 78, blend: 3 } } as const;

const out = process.argv[2], assets = 'public/mirage/coast';
if (!out) throw new Error('Pass a work folder');
mkdirSync(out, { recursive: true });
mkdirSync(assets, { recursive: true });
const again = process.argv[3] === 'again' && existsSync(join(out, 'lateral.f32'));
const save = (name: string, values: ArrayBufferView): void => writeFileSync(join(out, name), new Uint8Array(values.buffer, values.byteOffset, values.byteLength));

function kept(): Land {
  const read = (name: string): Float32Array => {
    const bytes = readFileSync(join(out ?? '.', `${name}.f32`));
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  };
  return { size: GRID.fine, step: GRID.half * 2 / (GRID.fine - 1), heights: read('heights'), wear: read('wear'), silt: read('silt'), station: read('station'), lateral: read('lateral') };
}

function smoothed(values: Float32Array, size: number, reach: number): Float32Array {
  let from = values;
  for (const stride of [1, size, 1, size]) {
    const to = new Float32Array(from.length), across = stride === 1 ? size : 1;
    for (let line = 0; line < size; line++) {
      const start = line * across, at = (k: number): number => from[start + clamp(k, 0, size - 1) * stride] ?? 0;
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += at(k);
      for (let k = 0; k < size; k++) {
        to[start + k * stride] = sum / (reach * 2 + 1);
        sum += at(k + reach + 1) - at(k - reach);
      }
    }
    from = to;
  }
  return from;
}

const softMin = (a: number, b: number, blend: number): number => {
  const share = clamp(0.5 + 0.5 * (b - a) / blend, 0, 1);
  return b + (a - b) * share - blend * share * (1 - share);
};

function settled(land: Land): Land {
  const { size, heights, station, lateral } = land, soft = smoothed(heights, size, SOFTEN.cells), done = new Float32Array(heights.length);
  for (let i = 0; i < done.length; i++) {
    const side = lateral[i] ?? 0, on = station[i] ?? 0, plain = heights[i] ?? 0;
    if (walled(on) && side > -4 && side < MESH.shelf) {
      done[i] = bankTop(on);
      continue;
    }
    const share = inHeadland(on) && Math.abs(side) < LAND.flankReach + 30 ? SOFTEN.cape * smoothstep(9, 16, Math.abs(side)) : smoothstep(...SOFTEN.from, side) * SOFTEN.share, soften = plain + ((soft[i] ?? plain) - plain) * share, { bank } = SOFTEN, roof = bankTop(on) + (side - bank.from) * bank.slope;
    const capped = walled(on) && side > 0 && side < bank.until ? softMin(soften, roof, bank.blend) : soften, height = walled(on) && side > 0 ? capped + (soften - capped) * smoothstep(bank.until - 26, bank.until, side) : soften;
    done[i] = height > 0 ? height * (1 - (1 - SOFTEN.tall) * smoothstep(...SOFTEN.tallFrom, side)) : height;
  }
  return { ...land, heights: done };
}

function meshLand(land: Land): { readonly vertices: Uint16Array; readonly triangles: Uint32Array; readonly low: number; readonly high: number } {
  const { size, heights, station, lateral } = land, at = (values: Float32Array, i: number): number => values[i] ?? 0;
  const tolerance = (i: number): number => MESH.near + Math.max(0, Math.abs(at(lateral, i)) - MESH.freeMetres) * MESH.perMetre;
  const wanted = (a: number, b: number, c: number): boolean => {
    const three = [a, b, c], levels = three.map((i) => at(heights, i)), sides = three.map((i) => Math.abs(at(lateral, i))), stations = three.map((i) => at(station, i));
    if (Math.max(...levels) < MESH.deep) return false;
    const open = stations.some((s) => !inHeadland(s));
    if (open && Math.max(...sides) < MESH.underRoad) return false;
    const portal = Math.min(...stations.flatMap((s) => [Math.abs(s - STATION.tunnelFrom), Math.abs(s - STATION.tunnelTo)]));
    return !(portal < MESH.portalMetres && Math.min(...sides) < MESH.portalLateral && Math.max(...levels) - Math.min(...levels) > MESH.portalRise);
  };
  const { places, triangles } = adaptiveMesh(heights, size, tolerance, wanted), low = LAND.seabed, high = places.reduce((most, i) => Math.max(most, at(heights, i)), low);
  const vertices = new Uint16Array(places.length * 4);
  places.forEach((i, k) => {
    const cut = Math.abs(at(lateral, i)) < MESH.cut.lateral && at(station, i) > MESH.cut.from && at(station, i) < MESH.cut.to, wide = at(lateral, i), side = walled(at(station, i)) ? clamp(wide, -MESH.side.reach, MESH.side.reach) : terraced(at(station, i)) ? clamp(wide > 0 ? wide * MESH.side.terrace : wide, -MESH.side.reach, MESH.side.reach) : MESH.side.open;
    vertices.set([(i % size) * 16, Math.round((at(heights, i) - low) / (high - low) * 65535), Math.floor(i / size) * 16, (cut ? 32768 : 0) + Math.round((side + MESH.side.reach) / (MESH.side.reach * 2) * 32767)], k * 4);
  });
  return { vertices, triangles, low, high };
}

function paintLand(land: Land): void {
  const { size } = MASK, normals = new Uint8Array(size * size * 3), masks = new Uint8Array(size * size * 3), wood = rolling(gradientNoise(131), 4), patch = rolling(gradientNoise(151), 4);
  const read = (values: Float32Array, column: number, row: number): number => values[row * land.size + column] ?? 0;
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const i = (row * size + column) * 3, a = read(land.heights, column, row), b = read(land.heights, column + 1, row), c = read(land.heights, column, row + 1), d = read(land.heights, column + 1, row + 1);
    const slopeX = (b - a + d - c) / 2 / land.step, slopeZ = (c - a + d - b) / 2 / land.step, length = Math.hypot(slopeX, 1, slopeZ), steep = Math.hypot(slopeX, slopeZ);
    normals.set([-slopeX / length, -slopeZ / length, 1 / length].map((value) => Math.round((value * 0.5 + 0.5) * 255)), i);
    const x = -GRID.half + (column + 0.5) * land.step, z = -GRID.half + (row + 0.5) * land.step, side = read(land.lateral, column, row), on = read(land.station, column, row);
    const tangle = wood(x / MASK.woodMetres, z / MASK.woodMetres) * 0.6 + patch(x / MASK.patchMetres, z / MASK.patchMetres) * 0.4;
    const rock = clamp(smoothstep(...MASK.rock, steep + patch(x / 11, z / 11) * 0.22) * 0.9 + smoothstep(...MASK.wearRock, read(land.wear, column, row)) * 0.45 * smoothstep(0.35, 0.8, steep), 0, 1);
    const silt = clamp(smoothstep(...MASK.silt, read(land.silt, column, row)) * (1 - rock) + smoothstep(0.1, 0.42, -tangle) * 0.7, 0, 1);
    const scrub = clamp((0.62 + tangle * 1.5) * (1 - rock * 0.72) * (1 - smoothstep(0.9, 1.5, steep)) * (1 - townShare(x, z) * 0.35), 0, 1) * (terraced(on) && side < 48 && side > 0 ? 0 : 1);
    masks.set([rock, silt, scrub].map((value) => Math.round(value * 255)), i);
  }
  writePng(join(out ?? '.', 'land-normal.png'), normals, size, size, 3);
  writePng(join(out ?? '.', 'land-mask.png'), masks, size, size, 3);
  save('land-mask.u8', masks);
}

function shoreDepth(land: Land): Uint8Array {
  const size = WATER.shoreTexture, pixels = new Uint8Array(size * size);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const x = ((column + 0.5) / size * 2 - 1) * WATER.shoreHalf, z = ((row + 0.5) / size * 2 - 1) * WATER.shoreHalf;
    const i = Math.round((z + GRID.half) / land.step) * land.size + Math.round((x + GRID.half) / land.step);
    pixels[row * size + column] = Math.round(clamp((LAND.seaLevel - (land.heights[i] ?? 0)) / WATER.shoreDepth, 0, 1) * 255);
  }
  return pixels;
}

const raw = again ? kept() : shapeLand(buildTrack(MIRAGE_COAST)), land = settled(raw);
if (!again) for (const key of ['heights', 'wear', 'silt', 'station', 'lateral'] as const) save(`${key}.f32`, raw[key]);
save('ground.f32', land.heights);
paintLand(land);
const { vertices, triangles, low, high } = meshLand(land), note: LandNote = { half: GRID.half, cells: (GRID.fine - 1) * 16, low, high, side: MESH.side.reach };
save('land-vertices.u16', vertices);
save('land-triangles.u32', triangles);
writeFileSync(join(out, 'land.json'), JSON.stringify(note));
const bytes = await writePack(`${assets}/land.bin`, note, [
  { name: 'vertices', values: vertices, stride: 8, squeeze: 'ATTRIBUTES' },
  { name: 'triangles', values: triangles, squeeze: 'TRIANGLES' },
  { name: 'shore', values: shoreDepth(land) },
]);
console.log(JSON.stringify({ vertices: vertices.length / 4, triangles: triangles.length / 3, low, high: Math.round(high), megabytes: +(bytes / 1048576).toFixed(2) }));
