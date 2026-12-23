import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BARRIER, beamProfile, wallProfile } from './barrier.ts';

test('the sea wall has a plinth, a waist and a coping that overhangs', () => {
  const { lateral, thick, height, coping, out, lip } = BARRIER.wall, points = wallProfile(), widthAt = (low: number, high: number): number => {
    const across = points.filter(({ y }) => y >= low && y <= high).map((point) => point.lateral);
    return Math.max(...across) - Math.min(...across);
  };
  assert.ok(Math.abs(widthAt(-1, 0) - (thick + out * 2)) < 1e-9);
  assert.ok(widthAt(height + 0.001, height + 0.01) >= thick + lip * 2 - 1e-9);
  assert.ok(Math.max(...points.map(({ y }) => y)) >= height + coping);
  assert.ok(points.every((point) => Math.abs(point.lateral - lateral) < thick));
});

test('the crash rail is a wave, not a plank', () => {
  const { lateral, half, middle } = BARRIER.rail, points = beamProfile(), bends = points.slice(1, -1).filter((point, i) => {
    const before = points[i]?.lateral ?? 0, after = points[i + 2]?.lateral ?? 0;
    return (point.lateral - before) * (after - point.lateral) < 0;
  });
  assert.ok(bends.length >= 3, String(bends.length));
  assert.ok(Math.abs((points[0]?.y ?? 0) - (middle - half)) < 1e-9);
  assert.ok(points.every((point) => Math.abs(point.lateral - lateral) < 0.3));
});
