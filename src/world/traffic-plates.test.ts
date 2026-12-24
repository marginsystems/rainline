import assert from 'node:assert/strict';
import { test } from 'node:test';
import { letterAt, PLATES, plateSheet, startsOf } from './traffic-plates.ts';

test('every plate is another number and fills its own cell', () => {
  const { numbers, sheet } = PLATES;
  assert.equal(new Set(numbers).size, numbers.length);
  assert.equal(numbers.length, sheet.columns * sheet.rows);
});

test('every letter on a plate has a shape of its own', () => {
  const { wide, tall } = PLATES.letter, letters = [...new Set(PLATES.numbers.join('').replaceAll(' ', ''))], shapes = letters.map((letter) => {
    const inside = letterAt(letter);
    let shape = '';
    for (let y = 2; y < tall; y += 4) for (let x = 2; x < wide; x += 4) shape += inside(x, y) > 0 ? '#' : '.';
    return shape;
  });
  shapes.forEach((shape, i) => {
    const ink = shape.replaceAll('.', '').length / shape.length;
    assert.ok(ink > 0.2 && ink < 0.7, `${letters[i] ?? ''} ${ink}`);
  });
  assert.equal(new Set(shapes).size, letters.length);
});

test('the letters stand in the middle and clear of each other and of the rim', () => {
  const { size: [wide], letter, rim } = PLATES;
  for (const number of PLATES.numbers) {
    const starts = startsOf(number).map(({ x }) => x), first = starts[0] ?? 0, last = (starts.at(-1) ?? 0) + letter.wide;
    assert.equal(starts.length, 7);
    assert.ok(Math.abs(first - (wide - last)) < 0.01 && first > rim.in + rim.wide + 8, number);
    starts.slice(1).forEach((x, i) => assert.ok(x - (starts[i] ?? 0) > letter.wide + 8, number));
  }
});

test('the sheet is dark letters on a light plate', () => {
  const { data, wide, tall } = plateSheet(), { sheet } = PLATES;
  assert.equal(data.length, wide * tall);
  PLATES.numbers.forEach((number, cell) => {
    const left = cell % sheet.columns * sheet.wide, top = Math.floor(cell / sheet.columns) * sheet.tall;
    let ink = 0;
    for (let y = 0; y < sheet.tall; y++) for (let x = 0; x < sheet.wide; x++) ink += (data[(top + y) * wide + left + x] ?? 0) / 255;
    const share = ink / sheet.wide / sheet.tall;
    assert.ok(share > 0.12 && share < 0.4, `${number} ${share}`);
    assert.equal(data[top * wide + left], 0);
  });
});

test('a round letter has a smooth outer edge without gaps', () => {
  const { wide, tall } = PLATES.letter, inside = letterAt('0');
  const edge = Array.from({ length: 361 }, (_, degree) => {
    const turn = degree / 180 * Math.PI;
    let out = 0;
    for (let far = 0; far < tall; far += 0.1) if (inside(wide / 2 + Math.cos(turn) * far, tall / 2 + Math.sin(turn) * far) > 0) out = far;
    return out;
  });
  edge.slice(1).forEach((out, i) => assert.ok(Math.abs(out - (edge[i] ?? 0)) < 1.6, `${i} ${edge[i]} ${out}`));
});
