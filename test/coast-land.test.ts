import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../sim/track.ts';
import { LAND } from '../src/world/mirage/ground-plan.ts';
import { CAPES, openCoast, type Crest } from '../tools/coast/capes.ts';
import { coverLand, streams, type Cover } from '../tools/coast/cover.ts';
import { idealLand, SHAPE, wornCape, type Land } from '../tools/coast/land.ts';
import { lowered, smoothed, SOFTEN } from '../tools/coast/settle.ts';

const SIZE = 65, STEP = 1.5;
const field = (at: (column: number, row: number) => number): Float32Array => Float32Array.from({ length: SIZE * SIZE }, (_, i) => at(i % SIZE, Math.floor(i / SIZE)));
const middle = (row: number, column = SIZE >> 1): number => row * SIZE + column;
const mean = (values: Float32Array, use: (column: number, row: number) => boolean): number => {
  const kept = [...values].filter((_, i) => use(i % SIZE, Math.floor(i / SIZE)));
  return kept.reduce((sum, value) => sum + value, 0) / kept.length;
};

test('each cape steps down from its top into the sea, with no beak and no drop of its whole height', () => {
  const coast = openCoast(), pace = 6, crests: readonly (readonly Crest[])[] = CAPES.crests;
  for (const line of crests) {
    const top = line.reduce((best, point) => (point[2] > best[2] ? point : best)), way = line.slice(line.indexOf(top)), heights: number[] = [];
    way.slice(1).forEach(([x, z], i) => {
      const [fromX, fromZ] = way[i] ?? [x, z], steps = Math.ceil(Math.hypot(x - fromX, z - fromZ) / pace);
      for (let k = 0; k < steps; k++) heights.push(coast.height(fromX + (x - fromX) * k / steps, fromZ + (z - fromZ) * k / steps, 0, 0));
    });
    heights.slice(1).forEach((height, i) => {
      const drop = (heights[i] ?? height) - height;
      assert.ok(drop > -2 && drop < Math.max(top[2] * 0.25, 12), `${top.join(', ')}: ${drop.toFixed(1)} m in one step`);
    });
    assert.ok((heights.at(-1) ?? 0) < top[2] * 0.2);
  }
});

test('the cape over the tunnel comes down to the sea over shoulders', () => {
  const track = buildTrack(MIRAGE_COAST), ideal = idealLand(track);
  for (let station = 450; station <= 560; station += 10) {
    const frame = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), above = (out: number): number => ideal(frame.x - frame.nx * out, frame.z - frame.nz * out, station, -out) - LAND.seaLevel;
    const top = above(16), middle = above(45) / top, low = above(62) / top;
    assert.ok(middle > 0.4 && middle < 0.88, `station ${station}: ${middle.toFixed(2)} of the top at 45 m`);
    assert.ok(low > 0.08 && low < 0.6, `station ${station}: ${low.toFixed(2)} of the top at 62 m`);
  }
});

test('rain cuts gullies into the cape and never carries a shoulder away', () => {
  assert.ok(wornCape(LAND.seabed, 20, 1) >= 20 - SHAPE.cape.gully);
  assert.ok(Math.abs(wornCape(19, 20, 1) - 19) < 0.2);
  assert.equal(wornCape(5, 20, 0), 5);
  assert.equal(wornCape(22, 20, 1), 22);
});

test('smoothing keeps an even slope and takes a spike down', () => {
  const slope = smoothed(field((column) => column * 0.4), SIZE, SOFTEN.cells), spike = smoothed(field((column, row) => (column === 32 && row === 32 ? 90 : 0)), SIZE, SOFTEN.cells);
  assert.ok(Math.abs((slope[middle(32)] ?? 0) - 32 * 0.4) < 0.001);
  assert.ok((spike[middle(32)] ?? 90) < 2);
});

test('far hills are lowered without a step and the sea bed stays', () => {
  for (let side = 0; side < 600; side++) assert.ok(Math.abs(lowered(100, side + 1) - lowered(100, side)) < 0.2);
  assert.equal(lowered(-20, 500), -20);
});

test('rain runs together on the floor of a valley', () => {
  const flow = streams(field((column, row) => Math.abs(column - 32) * 0.8 + (SIZE - row) * 0.5), SIZE);
  assert.ok((flow[middle(60)] ?? 0) > 10 * (flow[middle(60, 24)] ?? Infinity));
  assert.ok((flow[middle(60)] ?? 0) > 2 * (flow[middle(20)] ?? Infinity));
});

test('steep ground turns to rock, and scrub grows thicker in a hollow than on the ridge beside it', () => {
  const none = new Float32Array(SIZE * SIZE);
  const land = (heights: Float32Array): Land => ({ size: SIZE, step: STEP, heights, wear: none, silt: none, station: none.slice().fill(1000), lateral: none.slice().fill(200) }), cover = (heights: Float32Array): Cover => coverLand(land(heights), heights), base = LAND.seaLevel + 40;
  const face = cover(field((column) => base + Math.min(Math.max(column - 24, 0), 16) * STEP * 1.9));
  assert.ok(mean(face.rock, (column) => column > 27 && column < 37) > 0.7);
  assert.ok(mean(face.rock, (column) => column < 18) < 0.2);
  const waves = cover(field((column) => base + Math.cos(column / 16 * Math.PI) * 6));
  assert.ok(mean(waves.scrub, (column) => column % 32 > 12 && column % 32 < 20) > mean(waves.scrub, (column) => column % 32 < 4 || column % 32 > 28) + 0.08);
  for (const values of [face.rock, face.earth, face.scrub, waves.scrub]) assert.ok(values.every((value) => value >= 0 && value <= 1));
});
