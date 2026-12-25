import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { buildTrack } from '../../sim/track.ts';
import { DRESS, HOUSE_ROW, type DressNote } from '../../src/world/mirage/dress.ts';
import { harbourSite, insideHarbour } from '../../src/world/mirage/ground-plan.ts';
import { HARBOUR, harbourPlace, quayTop } from '../../src/world/mirage/harbour.ts';
import { openPack } from '../../src/world/mirage/pack.ts';
import { quarterOf } from '../../src/world/mirage/town.ts';
import { dealt, layQuay, LOOSE, loosenHill, loosenTown, plotOf, type Row } from './loosen.ts';
import { plotsMeet, type HouseSize } from './streets.ts';

await MeshoptDecoder.ready;

const { houses: sizes, paints } = JSON.parse(readFileSync('public/mirage/houses/houses.json', 'utf8')) as { readonly houses: readonly (HouseSize & { readonly roof: string })[]; readonly paints: readonly string[] };
const track = buildTrack(MIRAGE_COAST), F = HOUSE_ROW, wide = Object.keys(HOUSE_ROW).length, DEGREE = Math.PI / 180, nameOf = (row: Row): string => sizes[row[F.piece] ?? 0]?.name ?? '', flat = (row: Row): boolean => sizes[row[F.piece] ?? 0]?.roof === 'flat';
const GRID = 20, laid = Array.from({ length: GRID * GRID }, (_, i): Row => [i % sizes.length, (i % GRID) * 14, 40, Math.floor(i / GRID) * 14, 0.4, i % paints.length, (i * 0.618) % 1]), hill = loosenHill(laid, sizes), quay = layQuay(harbourPlace(track), sizes, paints.length);
const spread = (rows: readonly Row[]): number => Math.max(...rows.map((row) => row[F.yaw] ?? 0)) - Math.min(...rows.map((row) => row[F.yaw] ?? 0));

test('every deal gives a house that exists and fits its plot', () => {
  for (let pick = 0; pick < 1; pick += 0.01) assert.ok(sizes[dealt(pick, sizes)]?.roof === 'tile');
  for (let pick = 0; pick < 1; pick += 0.05) assert.ok((sizes[dealt(pick, sizes, 9, 9)]?.width ?? 99) <= 9);
  assert.equal(sizes[dealt(0.5, sizes, 1, 1)]?.name, 'house-04');
  assert.ok(Object.keys(LOOSE.deal).every((name) => sizes.some((size) => size.name === name)));
});

test('the hill loses houses, most flat roofs and most churches, and its houses turn and step', () => {
  assert.ok(hill.length < laid.length * 0.85 && hill.length > laid.length * 0.6, String(hill.length));
  assert.ok(hill.filter(flat).length < hill.length * 0.08);
  const bells = hill.filter((row) => nameOf(row) === LOOSE.church);
  assert.ok(bells.length > 0 && bells.length <= LOOSE.churches.most);
  for (const [i, bell] of bells.entries()) for (const other of bells.slice(i + 1)) assert.ok(Math.hypot((bell[F.x] ?? 0) - (other[F.x] ?? 0), (bell[F.z] ?? 0) - (other[F.z] ?? 0)) > LOOSE.churches.apart - LOOSE.hill.apart.most * 2);
  assert.ok(spread(hill) > 24 * DEGREE && spread(hill) < 70 * DEGREE);
  for (const row of hill) assert.ok((row[F.y] ?? 0) <= 40 && (row[F.y] ?? 0) >= 40 - LOOSE.hill.down - LOOSE.storey - 1e-6);
});

test('the old town above the road into the city stays closed: every house stands, none is wider than its plot allows, and churches rise near the road', () => {
  const old = laid.map((row, i): Row => [i % 5 === 0 ? sizes.findIndex(({ name }) => name === LOOSE.church) : row[F.piece] ?? 0, ...row.slice(1)]), kept = loosenHill(old, sizes, (row) => row[F.z] ?? 0), churches = kept.filter((row) => nameOf(row) === LOOSE.church);
  assert.equal(kept.length, old.length);
  assert.ok(kept.filter(flat).length === 0 && spread(kept) < spread(hill) * 0.6);
  for (const [i, row] of kept.entries()) assert.ok((sizes[row[F.piece] ?? 0]?.width ?? 99) <= (sizes[old[i]?.[F.piece] ?? 0]?.width ?? 0) + LOOSE.old.spare + 1e-6);
  assert.ok(churches.length > 2 && churches.length <= LOOSE.churches.most + LOOSE.old.churches.more);
});

test('houses that would stand in each other move apart, never far', () => {
  const near = (rows: readonly Row[]): number => rows.reduce((sum, row, i) => sum + rows.slice(i + 1).filter((other) => plotsMeet(plotOf(row, sizes, -0.6), plotOf(other, sizes, -0.6))).length, 0);
  assert.ok(near(hill) <= 2, String(near(hill)));
  const places = laid.map((row) => [row[F.x] ?? 0, row[F.z] ?? 0] as const);
  for (const row of hill) assert.ok(places.some(([x, z]) => Math.hypot(x - (row[F.x] ?? 0), z - (row[F.z] ?? 0)) < LOOSE.hill.apart.most + 1e-6));
});

test('the houses on the quay stand on their terraces, turned to and from each other, with gaps to look through', () => {
  const site = harbourSite(track), levels = HARBOUR.rows.map((_, level) => quay.filter((row) => Math.abs((row[F.y] ?? 0) + LOOSE.quay.set - quayTop(level)) < 0.01 || Math.abs((row[F.y] ?? 0) + LOOSE.quay.set + LOOSE.storey - quayTop(level)) < 0.01));
  assert.equal(levels.reduce((sum, rows) => sum + rows.length, 0), quay.length);
  for (const [level, rows] of levels.entries()) {
    assert.ok(rows.length >= 8 && spread(rows) > 35 * DEGREE, `level ${level} has ${rows.length}`);
    for (const [i, row] of rows.entries()) for (const other of rows.slice(i + 1)) assert.ok(!plotsMeet(plotOf(row, sizes), plotOf(other, sizes)), `level ${level}`);
    const ends = rows.map((row) => ({ at: site(row[F.x] ?? 0, row[F.z] ?? 0).lateral, half: (sizes[row[F.piece] ?? 0]?.width ?? 8) / 2 })).sort((a, b) => a.at - b.at), gaps = ends.slice(1).map(({ at, half }, i) => at - half - (ends[i]?.at ?? 0) - (ends[i]?.half ?? 0));
    assert.ok(gaps.filter((gap) => gap > 4).length >= 2, `level ${level} is a closed row`);
  }
  assert.ok(quay.every((row) => insideHarbour(site(row[F.x] ?? 0, row[F.z] ?? 0)) && !flat(row)));
});

test('the same town comes out twice, and a street that is neither hill nor terrace keeps its houses', () => {
  const [x, z] = harbourPlace(track).place(16, 6), street: Row = [3, x, 0.2, z, 1, 2, 0.5], terraces = HARBOUR.rows.map((_, level): Row => [2, ...harbourPlace(track).place(60 + level * 9, 1), 1, 2, 0.5].toSpliced(2, 0, quayTop(level) - LOOSE.quay.set)), rows = Float32Array.from([...laid.map((row) => row.map((value, k) => (k === F.x ? value + 900 : value))), street, ...terraces].flat()), once = loosenTown(track, rows, sizes, paints.length);
  assert.deepEqual(loosenTown(track, rows, sizes, paints.length), once);
  assert.ok(Math.abs(once.length - hill.length - 1 - quay.length) < 4);
  assert.deepEqual(once[hill.length]?.map(Math.fround), street.map(Math.fround));
  assert.ok(once.slice(hill.length + 1).every((row) => !plotsMeet(plotOf(row, sizes), plotOf(street, sizes))));
});

test('the town of the game is the loosened one', () => {
  const file = readFileSync(`public/${DRESS.file}`), pack = openPack<DressNote>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder), values = new Float32Array(pack.part('houses')), rows = Array.from({ length: values.length / wide }, (_, row): Row => [...values.subarray(row * wide, (row + 1) * wide)]);
  assert.ok(rows.length > 500 && rows.filter(flat).length < rows.length * 0.06 && rows.filter((row) => nameOf(row) === LOOSE.church).length <= LOOSE.churches.most + LOOSE.old.churches.more + 1);
  const site = harbourSite(track), front = rows.filter((row) => quarterOf(site(row[F.x] ?? 0, row[F.z] ?? 0)) === 'street'), terraces = layQuay(harbourPlace(track), sizes, paints.length, front);
  assert.equal(front.length, 8);
  assert.deepEqual(rows.slice(-terraces.length).map((row) => row.map(Math.fround)), terraces.map((row) => row.map(Math.fround)));
});
