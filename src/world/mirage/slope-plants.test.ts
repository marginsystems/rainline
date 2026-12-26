import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { seededRandom } from '../random.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { HILLSIDE, HILLSIDE_GLSL } from './hillside.ts';
import { GROUND_PARS, MASS_GLSL } from './land.ts';
import { tileAt } from './place.ts';
import { inStands, pickSites, SLOPE_PLANTS, slopePlants, standAt, STANDS } from './slope-plants.ts';

const track = buildTrack(MIRAGE_COAST), wide = Object.keys(PLANT_ROW).length;

test('one site at most is picked in each cell', () => {
  const plane = new THREE.PlaneGeometry(40, 40, 40, 40).rotateX(-Math.PI / 2), position = plane.getAttribute('position'), sites = pickSites(position, () => true, 5, 1, seededRandom(1));
  assert.ok(sites.length > 60 && sites.length < 90, String(sites.length));
});

test('slope plants stand on the ground they were picked from, above the sea and off the road', () => {
  const middle = tileAt(track, { station: 246, lateral: -44, y: 0, size: [1, 1, 1] }), land = new THREE.PlaneGeometry(160, 160, 60, 60).rotateX(-Math.PI / 2).translate(middle.x, 9, middle.z), empty = new Float32Array(0);
  const dress: Dress = { note: { rocks: [], plants: ['scrub-a', 'umbrella-a', 'grass-a'], houses: [], paints: [], poles: [] }, rocks: empty, plants: empty, houses: empty, poles: empty }, plants = slopePlants(track, land, dress);
  assert.ok(plants.length / wide > 100, String(plants.length / wide));
  for (let row = 0; row < plants.length; row += wide) assert.ok(Math.abs((plants[row + PLANT_ROW.y] ?? 0) - 9) < 0.5);
  assert.equal(slopePlants(track, land.clone().translate(0, SLOPE_PLANTS.shore - 10, 0), dress).length, 0);
});

test('trees far from the road stand in groups of tall ones with small ones between, and those beside the road keep their size', () => {
  const empty = new Float32Array(0), note = { rocks: [], plants: ['umbrella-a', 'scrub-a'], houses: [], paints: [], poles: [] }, rows: number[] = [], sizes = (plants: Float32Array): number[] => Array.from({ length: plants.length / wide }, (_, row) => plants[row * wide + PLANT_ROW.scale] ?? 0);
  const planted = (piece: number, lateral: number): Float32Array => {
    rows.length = 0;
    for (let station = 0; station < 2000; station += 20) {
      const { x, z } = tileAt(track, { station, lateral, y: 0, size: [1, 1, 1] }), row = new Array<number>(wide).fill(0);
      row[PLANT_ROW.piece] = piece;
      row[PLANT_ROW.x] = x;
      row[PLANT_ROW.z] = z;
      row[PLANT_ROW.scale] = 1;
      rows.push(...row);
    }
    return inStands(track, { note, rocks: empty, plants: Float32Array.from(rows), houses: empty, poles: empty });
  };
  assert.ok(sizes(planted(0, 12)).every((size) => size === 1) && sizes(planted(1, 12)).every((size) => size === 1));
  const shares = Array.from({ length: 4000 }, (_, i) => standAt((i % 63) * 31 - 900, Math.floor(i / 63) * 31 - 900)), tall = shares.filter((share) => share > 0.8).length / shares.length, small = shares.filter((share) => share < 0.2).length / shares.length;
  assert.ok(tall > 0.2 && small > 0.2, `${tall} ${small}`);
  for (let x = -900; x < 900; x += 3) assert.ok(Math.abs(standAt(x, 120) - standAt(x + 3, 120)) < 0.3);
  assert.ok(STANDS.size[0] > 0.4 && STANDS.size[1] < 1.4 && STANDS.clear[0] > 30);
});

test('the tall trees stand on the very groves that the hillside paints below them', () => {
  const [, scatter, spread] = /vec3 q = fract\(p\.xyx \* ([\d.]+)\);\s+q \+= dot\(q, q\.yzx \+ ([\d.]+)\);\s+return fract\(\(q\.x \+ q\.y\) \* q\.z\);/.exec(MASS_GLSL) ?? [], { metres, shares, apart, from } = HILLSIDE.grove;
  assert.ok(scatter && spread);
  assert.match(MASS_GLSL, /vec2 cell = floor\(p\), t = fract\(p\);\s+t \*= t \* \(3\.0 - 2\.0 \* t\);/);
  const fract = (value: number): number => value - Math.floor(value), painted = (x: number, y: number): number => {
    const a = fract(x * Number(scatter)), b = fract(y * Number(scatter)), q = [a, b, a], turned = [b, a, a], added = q.reduce((sum, value, i) => sum + value * ((turned[i] ?? 0) + Number(spread)), 0);
    return fract((a + added + b + added) * (a + added));
  };
  const noise = (x: number, y: number): number => {
    const i = Math.floor(x), j = Math.floor(y), ease = (t: number): number => t * t * (3 - 2 * t), u = ease(x - i), v = ease(y - j);
    return lerp(lerp(painted(i, j), painted(i + 1, j), u), lerp(painted(i, j + 1), painted(i + 1, j + 1), u), v);
  };
  assert.ok(HILLSIDE_GLSL.includes('vec2 turned = turn * place.xz;') && GROUND_PARS.includes('return mat2(c, -s, s, c);'));
  const sine = Math.sin(HILLSIDE.wide.turn), cosine = Math.cos(HILLSIDE.wide.turn);
  for (let i = 0; i < 400; i++) {
    const x = (i % 20) * 83 - 800, z = Math.floor(i / 20) * 71 - 700, across = cosine * x + sine * z, along = cosine * z - sine * x;
    const rough = noise(across / metres[0], along / metres[0]) * shares[0] + noise(across / metres[1] + apart[0], along / metres[1] + apart[1]) * shares[1];
    assert.ok(Math.abs(standAt(x, z) - smoothstep(from[0], from[1], rough)) < 1e-9);
  }
});
