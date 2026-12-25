import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { buildTrack } from '../../sim/track.ts';
import { HOUSE_ROW, PLANT_ROW, POLE_ROW, ROCK_ROW, type DressNote } from '../../src/world/mirage/dress.ts';
import { capePlants, capeRocks, joinRows } from './cape-dress.ts';
import { GROWN } from './grown.ts';
import { readGlb } from './kit.ts';
import { loosenTown, plotOf } from './loosen.ts';
import { writePack } from './pack.ts';
import { SPECIES } from './plants.ts';
import { standRocks } from './rocks.ts';
import { openGround, scatterPlants, standPoles } from './scatter.ts';
import { builtUp, layStreets, type HouseSize } from './streets.ts';

const [, , work] = process.argv;
if (!work) throw new Error('Pass the work folder that holds land/ and rocks/');
const { houses: sizes, paints } = JSON.parse(readFileSync('public/mirage/houses/houses.json', 'utf8')) as { readonly houses: readonly HouseSize[]; readonly paints: readonly string[] };
const track = buildTrack(MIRAGE_COAST), ground = openGround(join(work, 'land')), houses = loosenTown(track, layStreets(track, ground, sizes, paints.length).rows, sizes, paints.length), taken = builtUp(houses.map((row) => plotOf(row, sizes))), kit = readGlb(join(work, 'rocks/rocks.glb')), rocks = standRocks(track, ground, kit, taken), plants = scatterPlants(track, ground, { ...Object.fromEntries(Object.entries(SPECIES).map(([name, { nodes }]) => [name, Object.keys(nodes)])), ...Object.fromEntries(Object.entries(GROWN).map(([name, ends]) => [name, [...ends]])) }, taken), poles = standPoles(track, ground);
const note: DressNote = { rocks: rocks.names, plants: plants.names, houses: sizes.map(({ name }) => name), paints, poles: ['pole-a', 'pole-b'] };
const allRocks = joinRows(rocks.rows, capeRocks(ground, kit, rocks.names)), allPlants = joinRows(plants.rows, capePlants(ground, plants.names));
mkdirSync('public/mirage/coast', { recursive: true });
const bytes = await writePack('public/mirage/coast/dress.bin', note, [
  { name: 'rocks', values: allRocks, stride: Object.keys(ROCK_ROW).length * 4, squeeze: 'ATTRIBUTES' },
  { name: 'plants', values: allPlants, stride: Object.keys(PLANT_ROW).length * 4, squeeze: 'ATTRIBUTES' },
  { name: 'houses', values: Float32Array.from(houses.flat()), stride: Object.keys(HOUSE_ROW).length * 4, squeeze: 'ATTRIBUTES' },
  { name: 'poles', values: poles, stride: Object.keys(POLE_ROW).length * 4, squeeze: 'ATTRIBUTES' },
]);
console.log(JSON.stringify({ rocks: allRocks.length / Object.keys(ROCK_ROW).length, plants: allPlants.length / Object.keys(PLANT_ROW).length, houses: houses.length, poles: poles.length / Object.keys(POLE_ROW).length, kilobytes: Math.round(bytes / 1024) }));
