import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { frontPlates, PLATES } from './front-plates.ts';
import { FRONT } from './front-stone.ts';
import { atMouth, mouths } from './mouth.ts';

const ends = mouths(buildTrack(MIRAGE_COAST));

test('each plate has its own place on the painted sheet', () => {
  const cells = [PLATES.name, PLATES.height, PLATES.lamps, PLATES.boards].map(({ cell }) => cell);
  cells.forEach(([left, top, right, bottom], i) => {
    assert.ok(left >= 0 && top >= 0 && right <= PLATES.sheet.wide && bottom <= PLATES.sheet.tall && left < right && top < bottom);
    for (const other of cells.slice(i + 1)) assert.ok(right <= other[0] || other[2] <= left || bottom <= other[1] || other[3] <= top);
  });
});

test('a plate keeps the shape it was painted in', () => {
  for (const { cell: [left, top, right, bottom], half, tall } of [PLATES.name, PLATES.lamps, PLATES.boards]) {
    const painted = (right - left) / (bottom - top), hung = half * 2 / tall;
    assert.ok(Math.abs(painted / hung - 1) < 0.03, `${painted} ${hung}`);
  }
});

test('the plates hang in front of the stone and off the road', () => {
  for (const mouth of ends) {
    const plates = frontPlates(mouth), position = plates.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const [s, y, out] = atMouth(mouth, position.getX(i), position.getY(i), position.getZ(i));
      assert.ok(y > 11 ? Math.abs(s) < PLATES.name.half + 1e-3 : Math.abs(s) > 13, `${s} ${y}`);
      assert.ok(out >= FRONT.face && out < FRONT.face + 0.6, String(out));
    }
  }
});
