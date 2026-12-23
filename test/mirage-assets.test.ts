import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST, STATION } from '../sim/mirage/course.ts';
import { buildTrack } from '../sim/track.ts';
import { DRESS, HOUSE_ROW, PLANT_ROW, POLE_ROW, ROCK_ROW, type DressNote } from '../src/world/mirage/dress.ts';
import { coarseLocator } from '../src/world/mirage/ground-plan.ts';
import type { KitNote } from '../src/world/mirage/kit.ts';
import { openPack, type Pack } from '../src/world/mirage/pack.ts';
import { PROBES, probeBytes } from '../src/world/mirage/probes.ts';

const KITS = ['flora', 'scans', 'rocks', 'houses', 'poles'], LEVELS = ['near', 'mid', 'far', 'speck'], ROAD_HALF = 10.4, STEP = 1.5;

await MeshoptDecoder.ready;
function open<Note>(path: string): Pack<Note> {
  const file = readFileSync(`public/${path}`);
  return openPack<Note>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder);
}

const dress = open<DressNote>(DRESS.file), track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track);
const rowsOf = (name: string, wide: number): number[][] => {
  const values = [...dress.part(name)];
  assert.equal(values.length % wide, 0);
  return Array.from({ length: values.length / wide }, (_, row) => values.slice(row * wide, row * wide + wide));
};
const groups = { rocks: rowsOf('rocks', Object.keys(ROCK_ROW).length), plants: rowsOf('plants', Object.keys(PLANT_ROW).length), houses: rowsOf('houses', Object.keys(HOUSE_ROW).length), poles: rowsOf('poles', Object.keys(POLE_ROW).length) };

test('every rock, plant, house and pole names a real piece and stands at a real place', () => {
  for (const [name, rows] of Object.entries(groups)) {
    const names = dress.note[name as keyof typeof groups];
    assert.ok(rows.length > 20, name);
    for (const row of rows) {
      assert.ok(names[row[0] ?? -1], `${name} has no piece ${row[0]}`);
      assert.ok(row.every(Number.isFinite), name);
    }
  }
});

test('nothing grows or stands on the road', () => {
  for (const [name, rows] of Object.entries(groups)) for (const row of rows) {
    const [x = 0, , z = 0] = row.slice(1), at = locate(x, z);
    if (at.station > STATION.tunnelFrom && at.station < STATION.tunnelTo) continue;
    assert.ok(Math.abs(at.lateral) > ROAD_HALF - STEP, `${name} at ${at.station.toFixed(0)}, ${at.lateral.toFixed(1)} m`);
  }
});

test('each model gets lighter with distance and points only at its own corners', () => {
  for (const folder of KITS) for (const file of readdirSync(`public/mirage/${folder}`).filter((name) => name.endsWith('.bin'))) {
    const kit = open<KitNote>(`mirage/${folder}/${file}`), triangles = new Map<string, number>();
    kit.note.pieces.forEach((piece, i) => {
      const index = kit.part(`${i}i`), corners = kit.part(`${i}p`).length / 4;
      assert.ok(index.length > 0 && index.length % 3 === 0, piece.name);
      assert.ok(index.every((corner) => corner < corners), piece.name);
      triangles.set(piece.name, (triangles.get(piece.name) ?? 0) + index.length / 3);
    });
    for (const [name, count] of triangles) {
      const level = LEVELS.findIndex((end) => name.endsWith(`-${end}`)), next = triangles.get(name.replace(/-[a-z]+$/, `-${LEVELS[level + 1]}`));
      if (level >= 0 && next !== undefined) assert.ok(next <= count, `${file} ${name}`);
    }
  }
});

test('the baked probes fill the whole grid', () => {
  assert.equal(statSync(`public/${PROBES.file}`).size, probeBytes());
});
