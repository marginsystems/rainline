import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clamp } from '../../sim/math.ts';
import { MIRAGE_COAST, STATION } from '../../sim/mirage/course.ts';
import { buildTrack } from '../../sim/track.ts';
import { inHeadland, LAND, terraced } from '../../src/world/mirage/ground-plan.ts';
import type { LandNote } from '../../src/world/mirage/land.ts';
import { WATER } from '../../src/world/mirage/water.ts';
import { walled } from '../../src/world/mirage/wall.ts';
import { MASK } from './build-note.ts';
import { coverLand } from './cover.ts';
import { GRID, shapeLand, type Land } from './land.ts';
import { writePack } from './pack.ts';
import { writePng } from './png.ts';
import { adaptiveMesh } from './rtin.ts';
import { settled } from './settle.ts';

export const MESH = {
  near: 0.05, perMetre: 0.0042, freeMetres: 30, deep: LAND.seaLevel - 5,
  underRoad: 12, portalRise: 5, portalMetres: 4.5, portalLateral: 17,
  side: { reach: 62, open: 60, terrace: 17.4 / 48.5 },
  cut: { lateral: 62, from: STATION.tunnelTo + 14, to: STATION.funnelFrom + 44 },
} as const;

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
    vertices.set([(i % size) * 16, Math.round(Math.max(0, at(heights, i) - low) / (high - low) * 65535), Math.floor(i / size) * 16, (cut ? 32768 : 0) + Math.round((side + MESH.side.reach) / (MESH.side.reach * 2) * 32767)], k * 4);
  });
  return { vertices, triangles, low, high };
}

function paintLand(land: Land, raw: Float32Array): void {
  const { size } = MASK, { relief, rock, earth, scrub } = coverLand(land, raw), normals = new Uint8Array(size * size * 3), masks = new Uint8Array(size * size * 3);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const at = row * land.size + column, i = (row * size + column) * 3, corner = (values: Float32Array, dx: number, dz: number): number => values[at + dz * land.size + dx] ?? 0, middle = (values: Float32Array): number => (corner(values, 0, 0) + corner(values, 1, 0) + corner(values, 0, 1) + corner(values, 1, 1)) / 4;
    const a = corner(relief, 0, 0), b = corner(relief, 1, 0), c = corner(relief, 0, 1), d = corner(relief, 1, 1), slopeX = (b - a + d - c) / 2 / land.step, slopeZ = (c - a + d - b) / 2 / land.step, length = Math.hypot(slopeX, 1, slopeZ);
    normals.set([-slopeX / length, -slopeZ / length, 1 / length].map((value) => Math.round((value * 0.5 + 0.5) * 255)), i);
    masks.set([rock, earth, scrub].map((values) => Math.round(middle(values) * 255)), i);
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

const raw = again ? kept() : shapeLand(buildTrack(MIRAGE_COAST)), land: Land = { ...raw, heights: settled(raw) };
if (!again) for (const key of ['heights', 'wear', 'silt', 'station', 'lateral'] as const) save(`${key}.f32`, raw[key]);
save('ground.f32', land.heights);
paintLand(land, raw.heights);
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
