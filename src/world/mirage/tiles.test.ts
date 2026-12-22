import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOTION, overshoot, poseTile, type TileMotion, type TilePose } from './tiles.ts';

const MOTIONS: readonly TileMotion[] = ['flip', 'fold', 'peel', 'rise', 'lift', 'sink', 'grow', 'pulse'];
const pose = (motion: TileMotion, phase: number): TilePose => {
  const { across, up, roll, pitch, scale, width } = poseTile(motion, phase, { side: 1, seed: 0.4 }, { across: 0, up: 0, roll: 0, pitch: 0, scale: 1, width: 1 });
  return { across, up, roll, pitch, scale: scale * width, width };
};

test('an overshoot starts still and ends in place', () => {
  assert.ok(Math.abs(overshoot(0)) < 1e-6);
  assert.ok(Math.abs(overshoot(1) - 1) < 1e-6);
});

test('every motion moves and grows in small steps', () => {
  assert.ok(Object.keys(MOTION).length > 0);
  for (const motion of MOTIONS) for (let i = 0; i < 200; i++) {
    const a: Record<string, number> = { ...pose(motion, i / 200) }, b: Record<string, number> = { ...pose(motion, (i + 1) / 200) };
    for (const key of Object.keys(a)) assert.ok(Math.abs((b[key] ?? 0) - (a[key] ?? 0)) < 0.35, `${motion} ${key} at ${i}`);
  }
});
