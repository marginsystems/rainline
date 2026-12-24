import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { seededRandom } from '../random.ts';
import { bored, HORIZON, Horizon, reliefOf, sawFrom, strayed, type Eye, type Gap, type Relief } from './horizon.ts';

const GRID = 3, HALF = 240, ROW = HALF * 2 / GRID + 1, closed: Gap = () => false, HILLS = [[-150, 40, 34, 26], [-50, 100, 30, 22], [30, 50, 26, 20], [130, 90, 40, 28]] as const;
const height = (x: number, z: number): number => HILLS.reduce((sum, [hillX, hillZ, high, wide]) => sum + high * Math.exp(-(((x - hillX) ** 2 + (z - hillZ) ** 2) / wide ** 2)), 2 * Math.sin(x * 0.13) * Math.cos(z * 0.11));
const heights = Float32Array.from({ length: ROW * ROW }, (_, at) => height(at % ROW * GRID - HALF, Math.floor(at / ROW) * GRID - HALF)), corner = (i: number, j: number): number => heights[j * ROW + i] ?? 0;

function land(cutFrom = Infinity): THREE.BufferGeometry {
  const place: number[] = [], sides: number[] = [], cuts: number[] = [], corners: number[] = [];
  for (let j = 0; j < ROW; j++) for (let i = 0; i < ROW; i++) {
    const x = i * GRID - HALF;
    place.push(x, corner(i, j), j * GRID - HALF);
    sides.push(x);
    cuts.push(x > cutFrom ? 255 : 0);
    if (i < ROW - 1 && j < ROW - 1) corners.push(j * ROW + i, (j + 1) * ROW + i, j * ROW + i + 1, j * ROW + i + 1, (j + 1) * ROW + i, (j + 1) * ROW + i + 1);
  }
  const geometry = new THREE.BufferGeometry().setIndex(corners);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
  geometry.setAttribute('aCut', new THREE.BufferAttribute(Uint8Array.from(cuts), 1, true));
  return geometry;
}

function surface(x: number, z: number): number {
  const u = (x + HALF) / GRID, v = (z + HALF) / GRID, i = Math.min(ROW - 2, Math.floor(u)), j = Math.min(ROW - 2, Math.floor(v)), a = u - i, b = v - j;
  return a + b <= 1 ? corner(i, j) + a * (corner(i + 1, j) - corner(i, j)) + b * (corner(i, j + 1) - corner(i, j)) : corner(i + 1, j + 1) + (1 - a) * (corner(i, j + 1) - corner(i + 1, j + 1)) + (1 - b) * (corner(i + 1, j) - corner(i + 1, j + 1));
}

function seesPast(from: Eye, to: Eye): boolean {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z));
  for (let i = 1; i < steps; i++) if (surface(from.x + (to.x - from.x) * i / steps, from.z + (to.z - from.z) * i / steps) > from.y + (to.y - from.y) * i / steps) return false;
  return true;
}

const over = ({ sure, wide, x, z }: Relief, px: number, pz: number): number => sure[Math.floor((pz - z) / HORIZON.cell) * wide + Math.floor((px - x) / HORIZON.cell)] ?? NaN;
const day = reliefOf(land(), closed), flat = { day, night: day, tunnel: day };

test('the relief never stands above the land around it', () => {
  const random = seededRandom(5), spot = (): number => (random() * 2 - 1) * (HALF - HORIZON.cell * 2);
  for (let i = 0; i < 4000; i++) {
    const x = spot(), z = spot(), aside = (): number => (random() * 2 - 1) * HORIZON.cell;
    assert.ok(over(day, x, z) <= surface(x + aside(), z + aside()) + 1e-3);
  }
  assert.ok(over(day, 130, 90) > 25, 'a hill is still a hill');
});

test('what the hills hide is out of sight from anywhere the answer is used', () => {
  const random = seededRandom(9), horizon = new Horizon(flat);
  let hidden = 0;
  for (const [fromX, high] of [[0, 3], [-90, 12], [80, 40]] as const) {
    const from = horizon.look({ x: fromX, y: high, z: -60 }, 0, false);
    for (let i = 0; i < 300; i++) {
      const x = (random() * 2 - 1) * 200, z = random() * 250 - 20, room = 0.5 + random() * 9;
      let low = surface(x, z) - 30, top = low + 80;
      if (!horizon.hides(x, low, z, room)) continue;
      for (let k = 0; k < 12; k++) if (horizon.hides(x, (low + top) / 2, z, room)) low = (low + top) / 2; else top = (low + top) / 2;
      hidden++;
      for (let k = 0; k < 24; k++) {
        const turn = random() * Math.PI * 2, away = random() * HORIZON.slack, round = random() * Math.PI * 2, camera = { x: from.x + Math.cos(turn) * away, y: from.y, z: from.z + Math.sin(turn) * away };
        assert.equal(seesPast(camera, { x: x + Math.cos(round) * room, y: low, z: z + Math.sin(round) * room }), false, `${x} ${low} ${z}`);
      }
    }
  }
  assert.ok(hidden > 250, `${hidden}`);
});

test('nothing in front of a hill, above it or beside it is hidden', () => {
  const horizon = new Horizon(flat);
  horizon.look({ x: 0, y: 4, z: -60 }, 0, false);
  assert.equal(horizon.hides(50, 6, 130, 2), true);
  assert.equal(horizon.hides(50, 60, 130, 2), false);
  assert.equal(horizon.hides(20, 6, 0, 2), false);
  assert.equal(horizon.hides(0, 6, 130, 2), false);
  assert.equal(horizon.hides(50, 6, -190, 2), false);
  assert.equal(horizon.hides(50, 6, 130, 60), false);
});

test('every side of a thing counts, not only its middle', () => {
  const wide = 96, wall: Relief = { sure: Float32Array.from({ length: wide ** 2 }, (_, at) => (Math.floor(at / wide) === 60 && Math.abs(at % wide - 47.5) < 10 ? 40 : -Infinity)), wide, deep: wide, x: -240, z: -240 }, horizon = new Horizon({ day: wall, night: wall, tunnel: wall });
  horizon.look({ x: 0, y: 4, z: -60 }, 0, false);
  for (const side of [80, -80]) assert.deepEqual([2, 8].map((room) => horizon.hides(side, 10, 150, room)), [true, false], 'its width');
  assert.deepEqual([2, 8].map((room) => horizon.hides(0, 10, 67, room)), [true, false], 'its near side');
  assert.deepEqual([1, 20].map((room) => horizon.hides(0, 62, 150, room)), [true, false], 'its near side, taller than the eye');
  horizon.look({ x: 0, y: 60, z: -60 }, 0, false);
  assert.deepEqual([1, 20].map((room) => horizon.hides(0, 23, 150, room)), [true, false], 'its far side, lower than the eye');
});

test('land that is cut away hides nothing', () => {
  const road: Gap = (_x, _y, _z, side) => side > 0 && side < 60, night: Gap = (_x, _y, _z, _side, cut) => cut > 0, whole = new Horizon(flat), parted = new Horizon({ day: reliefOf(land(), road), night: reliefOf(land(80), night), tunnel: day }), eye = { x: 0, y: 4, z: -60 };
  const asked = (horizon: Horizon, turned: boolean): boolean[] => {
    horizon.look({ ...eye }, 0, turned);
    return ([[50, 130], [190, 160], [-190, 70]] as const).map(([x, z]) => horizon.hides(x, 6, z, 2));
  };
  assert.deepEqual(asked(whole, false), [true, true, true]);
  assert.deepEqual(asked(parted, false), [false, true, true]);
  assert.deepEqual(asked(parted, true), [true, false, true]);
});

test('an eye under the hill looks out through the bore, one in front of it does not', () => {
  const bore = Array.from({ length: 81 }, (_, i) => ({ x: 126 + i % 3 * 4, z: 40 + Math.floor(i / 3) * 4 })), horizon = new Horizon({ day, night: day, tunnel: bored(day, bore) });
  horizon.look({ x: 130, y: 4, z: -60 }, 0, false);
  assert.equal(horizon.hides(130, 6, 190, 2), true);
  horizon.look({ x: 130, y: 4, z: 80 }, 0, false);
  assert.equal(horizon.hides(130, 6, 190, 2), false);
  assert.equal(horizon.hides(190, 6, 130, 2), true);
});

test('an answer holds for a camera near the place it was made for', () => {
  const horizon = new Horizon(flat), eye = { x: 0, y: 4, z: -60 }, from = horizon.look(eye, 0, false), camera = new THREE.PerspectiveCamera(), seen = (x: number, y: number, z: number): boolean => {
    camera.position.set(x, y, z);
    camera.updateMatrixWorld();
    return sawFrom(from, camera);
  };
  assert.equal(horizon.look({ ...eye }, 0, false), from, 'one place is worked out once');
  for (const ahead of [0, HORIZON.step]) {
    assert.equal(seen(0, 4, -60 + ahead), true);
    assert.equal(strayed(from, { ...eye, z: eye.z + ahead }), false);
  }
  assert.equal(seen(0, 4 + HORIZON.rise * 0.9, -60), true);
  assert.equal(seen(0, 4 + HORIZON.rise * 1.1, -60), false);
  assert.equal(seen(0, 4, -80), false);
  assert.equal(strayed(from, { ...eye, z: -80 }), true);
  assert.equal(strayed(from, { ...eye, y: 6 }), true);
});
