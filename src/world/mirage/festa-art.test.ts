import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOARD_SHEET, CLOTH_SHEET, paintBoards, paintCloth, type Cell, type Pen } from './festa-art.ts';

const apart = (a: Cell, b: Cell): boolean => a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1];
const SHEETS: readonly { readonly size: readonly [number, number]; readonly cells: readonly Cell[] }[] = [
  { size: CLOTH_SHEET.size, cells: [CLOTH_SHEET.start, CLOTH_SHEET.town, ...CLOTH_SHEET.banners, ...CLOTH_SHEET.flags, ...CLOTH_SHEET.swatches, CLOTH_SHEET.arrivo] },
  { size: BOARD_SHEET.size, cells: [BOARD_SHEET.board, BOARD_SHEET.timber, ...BOARD_SHEET.posters] },
];

function drawn(paint: (pen: Pen) => void): { readonly words: readonly string[]; readonly numbers: readonly number[]; readonly open: number } {
  const words: string[] = [], numbers: number[] = [];
  let open = 0;
  const pen = new Proxy<Record<string | symbol, unknown>>({}, {
    get: (kept, name) => name in kept ? kept[name] : (...values: unknown[]): { readonly width: number } => {
      if (name === 'save') open++;
      if (name === 'restore') open--;
      if (name === 'fillText') words.push(String(values[0]));
      numbers.push(...values.filter((value): value is number => typeof value === 'number'));
      return { width: 100 };
    },
  });
  paint(pen as unknown as Pen);
  return { words, numbers, open };
}

test('every picture has its own place on its sheet', () => {
  for (const { size: [width, height], cells } of SHEETS) cells.forEach((cell, i) => {
    assert.ok(cell[0] >= 0 && cell[1] >= 0 && cell[0] + cell[2] <= width && cell[1] + cell[3] <= height, cell.join());
    for (const other of cells.slice(i + 1)) assert.ok(apart(cell, other), `${cell.join()} on ${other.join()}`);
  });
});

test('the cloths and boards tell of the launch of the Aurora tonight', () => {
  const cloth = drawn(paintCloth), boards = drawn(paintBoards);
  for (const { numbers, open } of [cloth, boards]) {
    assert.ok(numbers.length > 1000 && numbers.every(Number.isFinite));
    assert.equal(open, 0);
  }
  for (const word of ['AURORA', 'STASERA IL LANCIO', 'VIVA AURORA', 'STASERA', 'ARRIVO']) assert.ok(cloth.words.includes(word), word);
  for (const word of ['LANCIO', 'AURORA', 'VIVA AURORA']) assert.ok(boards.words.includes(word), word);
});
