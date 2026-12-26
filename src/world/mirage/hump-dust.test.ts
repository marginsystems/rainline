import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { HUMP, HUMP_DONE, HUMP_WAVE, humpRise } from '../../../sim/mirage/hump.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { HUMP_DUST, planHumpDust } from './hump-dust.ts';

const track = buildTrack(MIRAGE_COAST), { puffs, clouds, clods } = planHumpDust(track), lasts = HUMP_DONE - HUMP_WAVE.wakes;

test('every joint throws dust while its slab moves, and none of it is left in the air for long', () => {
  assert.ok(puffs.length > 250 && puffs.length < 480 && clouds.length === 0, `${puffs.length}`);
  for (const { from, born, life } of puffs) assert.ok(from.every(Number.isFinite) && born > 0 && born < lasts && life < 3.3, `${born}`);
  const rolling = (near: number, far: number): number => { const some = puffs.filter(({ from: [x, , z] }) => { const { progress } = locate(track, x, z, null); return progress >= near && progress < far; }); return some.reduce((sum, { born }) => sum + born, 0) / some.length; };
  assert.ok(rolling(70, 90) < rolling(50, 70) && rolling(50, 70) < rolling(HUMP.from, 50));
});

test('no dust reaches the cars waiting on the grid', () => {
  for (const { from: [x, , z], way, size: [, grown], wide } of puffs) {
    const { progress } = locate(track, x + way[0], z + way[2], null);
    assert.ok(progress - grown * wide / 2 > 4, `${progress} ${grown}`);
  }
});

test('lumps of tarmac break off the slabs, fly up and fall back through the road', () => {
  assert.ok(clods.length > 90 && clods.length < 160, `${clods.length}`);
  for (const { at: [x, y, z], released, fly, size, floor } of clods) {
    const { progress } = locate(track, x, z, null), road = track.relief?.height(progress, 0, 0) ?? 0, slab = road + humpRise(progress, released + HUMP_WAVE.wakes);
    assert.ok(y > road - 0.05 && y < slab + HUMP_DUST.clods.above[1] + 0.05, `${y} above ${road}, slab at ${slab}`);
    assert.ok(released > 0 && released < lasts && fly[1] > 0 && Math.max(...size) < 1.3);
    assert.ok(floor + Math.max(...size) / 2 < road && y > floor, `${floor} ${road}`);
  }
});
