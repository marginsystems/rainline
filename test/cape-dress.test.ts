import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATION } from '../sim/mirage/course.ts';
import { PLANT_ROW, ROCK_ROW } from '../src/world/mirage/dress.ts';
import { LAND } from '../src/world/mirage/ground-plan.ts';
import { CAPE_DRESS, capePlants, capeRocks, joinRows, seated } from '../tools/coast/cape-dress.ts';
import type { GlbPart } from '../tools/coast/kit.ts';
import type { Ground } from '../tools/coast/scatter.ts';

const { area: { x: [west], z: [north, south] } } = CAPE_DRESS, TOP = 34, BROW = -36, CLOSE = 0.01;
const ground: Ground = {
  height: (x) => Math.max(LAND.seabed, TOP - Math.max(0, x - BROW)),
  at: (field, x, z) => (field === 'station' ? STATION.tunnelFrom + (z - north) / (south - north) * (STATION.tunnelTo - STATION.tunnelFrom) : west - x),
  mask: () => 0,
};

function wedge(name: string, half: number, high: number): GlbPart {
  const corners: number[] = [];
  for (let side = -4; side <= 4; side++) for (let level = 0; level <= 6; level++) for (const back of [0, 0.3]) corners.push(side / 4 * half, level / 6 * high, -(level / 12 + back) * high);
  return { name: `${name}-far`, material: 'stone', index: new Uint32Array(), position: Float32Array.from(corners), normal: new Float32Array(), uv: new Float32Array(), colour: null };
}

const NAMES = ['long-a', 'layer-a', 'ledge-a', 'round-a'], PARTS = [wedge('long-a', 10, 7.2), wedge('layer-a', 2.5, 3.6), wedge('ledge-a', 1.4, 2.5), wedge('round-a', 4.1, 5)], KINDS = CAPE_DRESS.bushes.mix.map(([kind]) => `${kind}-a`);
const rowsOf = (values: Float32Array, wide: number): number[][] => Array.from({ length: values.length / wide }, (_, i) => [...values.subarray(i * wide, (i + 1) * wide)]);
const rocks = rowsOf(capeRocks(ground, PARTS, NAMES), Object.keys(ROCK_ROW).length), plants = rowsOf(capePlants(ground, KINDS), Object.keys(PLANT_ROW).length);
const behindMouth = (x: number, z: number): number => Math.min(ground.at('station', x, z) - STATION.tunnelFrom, STATION.tunnelTo - ground.at('station', x, z));

test('rocks on the cape are rooted in the slope and stay clear of the road and both mouths', () => {
  assert.ok(rocks.length > 40, `${rocks.length} rocks`);
  for (const row of rocks) {
    const read = (field: keyof typeof ROCK_ROW): number => row[ROCK_ROW[field]] ?? 0, x = read('x'), z = read('z'), name = NAMES[read('piece')] ?? '', corners = PARTS[read('piece')]?.position ?? new Float32Array();
    assert.ok(behindMouth(x, z) > CAPE_DRESS.behind - CLOSE && ground.at('lateral', x, z) < CAPE_DRESS.lateral[1] + CLOSE, `${name} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    if (name.startsWith(CAPE_DRESS.boulders.kind)) continue;
    const scale = read('scale'), tall = read('tall'), high = corners.reduce((most, value, i) => (i % 3 === 1 ? Math.max(most, value) : most), 0) * scale * tall;
    const { hangs, proud } = seated(ground, corners, { x, y: read('y'), z, yaw: read('yaw'), pitch: read('pitch'), scale, tall }, high * CAPE_DRESS.root);
    assert.ok(hangs < CLOSE, `the foot of ${name} hangs ${hangs.toFixed(2)} m over the ground`);
    assert.ok(proud < high * CAPE_DRESS.proud + CLOSE, `${name} stands ${proud.toFixed(2)} m out of the slope`);
  }
});

test('bushes grow on the slope, not in the sea and not on the flat top', () => {
  assert.ok(plants.length > 100, `${plants.length} plants`);
  for (const row of plants) {
    assert.ok((row[PLANT_ROW.y] ?? 0) > LAND.seaLevel + 1);
    assert.ok((row[PLANT_ROW.x] ?? 0) > BROW - CAPE_DRESS.feel);
  }
});

test('the cape is dressed the same way every time', () => {
  assert.deepEqual(rowsOf(capeRocks(ground, PARTS, NAMES), Object.keys(ROCK_ROW).length), rocks);
  assert.deepEqual(rowsOf(capePlants(ground, KINDS), Object.keys(PLANT_ROW).length), plants);
});

test('new rows go behind the old ones', () => {
  assert.deepEqual([...joinRows(Float32Array.of(1, 2), Float32Array.of(3))], [1, 2, 3]);
});
