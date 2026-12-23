import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { PLANT_ROW, ROCK_ROW, type Dress } from './dress.ts';
import { FRONT } from './front-stone.ts';
import { LAND } from './ground-plan.ts';
import { clearFront, fillHeight, heightsAt, mouthBanks, mouthPlants, mouthRocks, shoulderHeight, SLOPE, soilHeight, withMouthDress, yawToward } from './mouth-slope.ts';
import { atMouth, inWorld, mouths } from './mouth.ts';
import { TUNNEL } from './tunnel.ts';

const track = buildTrack(MIRAGE_COAST), ends = mouths(track), rocks = ['long-a', 'long-b', 'round-a', 'round-b', 'layer-a', 'layer-b', 'ledge-a'], plants = ['grass-a', 'didelta-a', 'umbrella-a', 'rooibos-a', 'lucida-a'], rockWide = Object.keys(ROCK_ROW).length, plantWide = Object.keys(PLANT_ROW).length;

const step = (flank: number, out: number): number => out < 0 ? 12 - Math.max(0, flank) * 0.4 : -Math.max(0, flank) * 0.4;

function cutLand(): THREE.BufferGeometry {
  const positions: number[] = [], indices: number[] = [], [left, right] = [-60, 60], outs = [-30, -20, -12, -6, -3, -0.01, 0.01, 3, 6, 12, 20, 30];
  for (const mouth of ends) {
    const first = positions.length / 3, across = (right - left) / 4 + 1;
    for (const out of outs) for (let i = 0; i < across; i++) {
      const flank = left + i * 4;
      positions.push(...inWorld(mouth, [flank * mouth.sea, step(flank, out), out]));
    }
    for (let row = 0; row < outs.length - 1; row++) for (let i = 0; i < across - 1; i++) {
      const a = first + row * across + i;
      indices.push(a, a + 1, a + across, a + 1, a + across + 1, a + across);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

const land = cutLand();

const rockRow = (fields: Partial<Record<keyof typeof ROCK_ROW, number>>): Float32Array => {
  const row = new Float32Array(rockWide);
  for (const [field, at] of Object.entries(ROCK_ROW)) row[at] = Object.entries(fields).find(([name]) => name === field)?.[1] ?? 0;
  return row;
};

test('the terrain is read back at any point near a mouth', () => {
  for (const mouth of ends) {
    const heights = heightsAt(land, mouth);
    for (const [flank, out] of [[-20, -4], [20, -4], [20, 4], [20, 9]] as const) assert.ok(Math.abs(heights(flank, out) - step(flank, out)) < 0.05, `${flank} ${out} ${heights(flank, out)}`);
    assert.ok(heights(200, 0) < -5);
  }
});

test('the earth behind the parapet meets the wall below its coping and the hill at its back', () => {
  for (const mouth of ends) {
    const heights = heightsAt(land, mouth), { over, fill: { outs } } = SLOPE;
    for (const flank of [-12, 0, 8]) {
      assert.ok(fillHeight(mouth, heights, flank, outs[0]) < FRONT.parapet.to, String(flank));
      assert.ok(Math.abs(fillHeight(mouth, heights, flank, outs[outs.length - 1] ?? 0) - heights(flank, -8) - over) < 0.6);
    }
  }
});

test('the sea side falls in one slope instead of a cut, and its earth ends below the wings', () => {
  for (const mouth of ends) {
    const heights = heightsAt(land, mouth), { outs } = SLOPE.shoulder;
    for (const flank of [24, 27, 30]) outs.slice(1).forEach((out, i) => {
      const before = outs[i] ?? out, steep = Math.abs(soilHeight(mouth, heights, flank, out) - soilHeight(mouth, heights, flank, before)) / Math.abs(before - out);
      assert.ok(steep < 3.5, `${flank} ${out} ${steep}`);
    });
    for (const { from, to, top } of FRONT.wings.sea) for (const share of [0.1, 0.5, 0.9]) assert.ok(shoulderHeight(mouth, heights, from + (to - from) * share, 0.75) < top);
  }
});

test('the slopes are whole, keep off the road and stay behind the face of the wall', () => {
  const banks = mouthBanks(track, land), face = FRONT.face + FRONT.wings.set;
  assert.equal(banks.length, 4);
  banks.forEach((bank, i) => {
    const mouth = ends[i < 2 ? 0 : 1], position = bank.getAttribute('position'), index = bank.getIndex(), at = (corner: number): readonly [number, number, number] => atMouth(mouth, position.getX(corner), position.getY(corner), position.getZ(corner));
    for (let k = 0; k < position.count; k++) {
      const [s, y, out] = at(k);
      assert.ok(Number.isFinite(y));
      assert.ok(Math.abs(s) > WIDTH.wall || out < FRONT.face, `${s} ${out}`);
    }
    for (let k = 0; k < (index?.count ?? 0); k += 3) {
      const corners = [0, 1, 2].map((corner) => at(index?.getX(k + corner) ?? 0));
      if (corners.every(([s]) => s * mouth.sea > 16.5 && s * mouth.sea < 22.4) && corners.some(([, , out]) => out > face)) assert.ok(corners.every(([, y]) => y < 0), corners.join(' '));
    }
  });
});

test('rocks and plants stand beside the road, above the sea, and use only kinds that exist', () => {
  const stones = mouthRocks(track, land, rocks), green = mouthPlants(track, land, plants);
  assert.equal(stones.length / rockWide, SLOPE.rocks.length * 2);
  assert.ok(green.length / plantWide > 300);
  for (let row = 0; row < stones.length / rockWide; row++) assert.ok(Math.abs(stones[row * rockWide + ROCK_ROW.wide] ?? 0) > 18);
  for (let row = 0; row < green.length / plantWide; row++) {
    const at = [PLANT_ROW.x, PLANT_ROW.y, PLANT_ROW.z].map((field) => green[row * plantWide + field] ?? NaN) as [number, number, number], near = ends.map((mouth) => atMouth(mouth, ...at)).sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]))[0];
    assert.ok(near && (Math.abs(near[0]) > WIDTH.wall || near[1] > TUNNEL.bandTop + TUNNEL.rise * Math.sqrt(1 - (near[0] / TUNNEL.wall) ** 2) + 0.4), near?.join());
    assert.ok(at[1] > LAND.seaLevel);
  }
  assert.deepEqual(green, mouthPlants(track, land, plants));
  assert.equal(mouthRocks(track, land, []).length, 0);
});

test('a rock stands over the end of the sea wing, from below the road to above half its height', () => {
  const wing = FRONT.wings.sea[FRONT.wings.sea.length - 1], [wide] = SLOPE.kit.layer, high = 3.5;
  assert.ok(wing && SLOPE.rocks.some(({ piece, flank, level = 0, out, scale, tall }) => piece.startsWith('layer') && flank > wing.to && flank - wide / 2 * scale < wing.to - 0.4 && out > FRONT.face && level < -2 && level + high * scale * tall > wing.top / 2));
});

test('nothing grows in front of the name plate', () => {
  for (const { flank: [from, to], level } of SLOPE.plants) if (level && level[0] > FRONT.cornice.at) assert.ok(from >= FRONT.attic.half || to <= -FRONT.attic.half, `${from} ${to}`);
});

test('plants in the joints lean out of the wall, whatever row they get', () => {
  for (const row of [0, 7, 1234]) for (const lean of [0.5, 1.1]) for (const heading of [-2.4, 0.7]) {
    const up = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(lean * Math.sin(row), yawToward(row, lean, heading), lean * Math.cos(row), 'YXZ')), out = Math.hypot(up.x, up.z);
    assert.ok(out > 0.4 && Math.hypot(up.x / out - Math.sin(heading), up.z / out - Math.cos(heading)) < 1e-9, `${row} ${lean} ${heading}`);
  }
});

test('a long rock behind the front is pushed back until it no longer comes through the wall', () => {
  for (const mouth of ends) {
    const along = Math.atan2(mouth.right[0] * mouth.sea, mouth.right[1] * mouth.sea), place = (flank: number, out: number, scale: number): Float32Array => {
      const [x, y, z] = inWorld(mouth, [flank * mouth.sea, 0, out]);
      return rockRow({ piece: 0, x, y, z, yaw: along, scale, tall: 1 });
    };
    const outOf = (row: Float32Array): number => atMouth(mouth, row[ROCK_ROW.x] ?? 0, row[ROCK_ROW.y] ?? 0, row[ROCK_ROW.z] ?? 0)[2], through = clearFront(track, place(18, -8, 1), rocks), far = place(18, -14, 1), ahead = place(18, 9, 1);
    assert.ok(Math.abs(outOf(through) + SLOPE.kit.long[0] / 2 - SLOPE.clear.out) < 1e-3, String(outOf(through)));
    assert.deepEqual(clearFront(track, far, rocks), far);
    assert.deepEqual(clearFront(track, ahead, rocks), ahead);
  }
});

test('what was placed before keeps its rows', () => {
  const dress: Dress = { note: { rocks, plants, houses: [], paints: [], poles: [] }, rocks: Float32Array.from({ length: rockWide }, (_, i) => i), plants: Float32Array.from({ length: plantWide }, (_, i) => i), houses: new Float32Array(0), poles: new Float32Array(0) }, more = withMouthDress(track, land, dress);
  assert.deepEqual(more.rocks.slice(0, rockWide), dress.rocks);
  assert.deepEqual(more.plants.slice(0, plantWide), dress.plants);
  assert.ok(more.rocks.length > dress.rocks.length && more.plants.length > dress.plants.length);
});
