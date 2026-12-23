import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DRESS, HOUSE_ROW, PLANT_ROW, POLE_ROW, ROCK_ROW, type Dress, type DressNote } from './dress.ts';
import type { LandNote } from './land.ts';
import { openPack, type Pack } from './pack.ts';
import { clearedForStation, onTerrace, STATION_GROUND } from './station-ground.ts';

await MeshoptDecoder.ready;

const EDGE = 3, MOST = 0.02;
const ROWS = { rocks: ROCK_ROW, plants: PLANT_ROW, houses: HOUSE_ROW, poles: POLE_ROW } as const;

function open<Note>(path: string): Pack<Note> {
  const file = readFileSync(`public/${path}`);
  return openPack<Note>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder);
}

test('the terrace covers the hill under it, and its foot reaches into the hill all round', () => {
  const land = open<LandNote>('mirage/coast/land.bin'), { half, cells, low, high } = land.note, packed = land.part('vertices'), under: number[] = [], beside: number[] = [];
  for (let at = 0; at < packed.length; at += 4) {
    const x = (packed[at] ?? 0) * half * 2 / cells - half, y = low + (packed[at + 1] ?? 0) / 65535 * (high - low), z = (packed[at + 2] ?? 0) * half * 2 / cells - half;
    if (onTerrace(x, z)) under.push(y - STATION_GROUND.y);
    else if (onTerrace(x, z, EDGE)) beside.push(y - STATION_GROUND.y);
  }
  assert.ok(under.length > 100 && beside.length > 50);
  assert.ok(Math.max(...under) < 0, `the hill comes ${Math.max(...under).toFixed(2)} m through the terrace`);
  assert.ok(Math.min(...beside) > -STATION_GROUND.foot, `the foot hangs over the hill, which is ${(-Math.min(...beside)).toFixed(2)} m down`);
});

test('plants and houses make room for the station, and everything else stays where it was', () => {
  const pack = open<DressNote>(DRESS.file), rows = (name: string): Float32Array => new Float32Array(pack.part(name));
  const dress: Dress = { note: pack.note, rocks: rows('rocks'), plants: rows('plants'), houses: rows('houses'), poles: rows('poles') }, cleared = clearedForStation(dress);
  for (const name of ['rocks', 'plants', 'houses', 'poles'] as const) {
    const row = ROWS[name], wide = Object.keys(row).length, was = dress[name], now = cleared[name], spare = name === 'houses' ? STATION_GROUND.houseSpare : STATION_GROUND.spare;
    let moved = 0;
    assert.equal(now.length, was.length);
    for (let at = 0; at < was.length; at++) {
      const first = at - at % wide, inside = onTerrace(was[first + row.x] ?? 0, was[first + row.z] ?? 0, spare), sinks = inside && at % wide === row.y;
      if (sinks) moved++;
      assert.ok(Math.abs((was[at] ?? 0) - (sinks ? STATION_GROUND.bury : 0) - (now[at] ?? 0)) < 0.001, `${name} ${at}`);
    }
    assert.ok(moved <= was.length / wide * MOST, `${moved} ${name} are gone`);
  }
});
