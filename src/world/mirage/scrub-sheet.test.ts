import assert from 'node:assert/strict';
import { test } from 'node:test';
import { growScrub, SCRUB_SHEET } from './scrub-sheet.ts';

const { size, metres } = SCRUB_SHEET, RANK = 2, BARE = 255, pixels = growScrub();
const rankAt = (column: number, row: number): number => pixels[((row + size) % size * size + (column + size) % size) * 4 + RANK] ?? BARE;
const lines = Array.from({ length: size }, (_, k) => k);

test('a growth of a third covers a third of the ground, and so on', () => {
  for (const growth of [0.1, 0.33, 0.6, 0.9]) {
    const covered = lines.reduce((sum, row) => sum + lines.filter((column) => rankAt(column, row) < growth * BARE).length, 0) / size ** 2;
    assert.ok(Math.abs(covered - growth) < 0.03, `${growth} covers ${covered.toFixed(3)}`);
  }
});

test('the sheet repeats without a seam', () => {
  const jump = (line: number, across: boolean): number => lines.reduce((sum, k) => sum + Math.abs(across ? rankAt(line, k) - rankAt(line - 1, k) : rankAt(k, line) - rankAt(k, line - 1)), 0) / size;
  const inner = lines.slice(1).reduce((most, line) => Math.max(most, jump(line, true), jump(line, false)), 0);
  assert.ok(Math.max(jump(0, true), jump(0, false)) <= inner);
});

test('the bushes come in very different sizes', () => {
  const spans: number[] = [];
  for (const row of lines) {
    let span = 0;
    for (const column of lines) {
      if (rankAt(column, row) < 0.3 * BARE) span++;
      else if (span > 0) {
        spans.push(span * metres / size);
        span = 0;
      }
    }
  }
  spans.sort((a, b) => a - b);
  const at = (share: number): number => spans[Math.floor(share * spans.length)] ?? 0;
  assert.ok(at(0.95) > at(0.25) * 4, `${at(0.25).toFixed(2)} to ${at(0.95).toFixed(2)} m`);
});
