import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { artWindow, BUS_LINES, COMPANIES, inksOf, markRow, markRows, MOST_INKS, MOST_MARKS, RIG_INKS, RIG_MARKS, RIG_SHEETS, rigSheets, shadeViewOf, shadeWindow, type RigFace, type RigName } from './rig-dress.ts';

const NAMES: readonly RigName[] = ['truck', 'van', 'bus'];
const FACES: readonly RigFace[] = ['left', 'right', 'front', 'rear'];

function drawnBy(name: string): unknown {
  const text = readFileSync('tools/traffic_paint.py', 'utf8').split(`${name} = json.loads('''`)[1]?.split("''')")[0];
  return JSON.parse(text ?? 'null');
}

test('the shader reads the sheets where the paint script draws them', () => {
  assert.deepEqual(drawnBy('SHADE'), RIG_SHEETS.shades);
  assert.deepEqual(drawnBy('LETTERS'), RIG_SHEETS.arts);
});

test('no two views of the wear sheet share a place, and none leaves it', () => {
  const { views, size } = RIG_SHEETS.shades, boxes = Object.values(views);
  boxes.forEach(([x, y, wide, high], i) => {
    assert.ok(x >= 0 && y >= 0 && x + wide <= size && y + high <= size);
    for (const [left, top, across, down] of boxes.slice(i + 1)) assert.ok(x + wide <= left || left + across <= x || y + high <= top || top + down <= y);
  });
});

test('every side of every vehicle finds its own view', () => {
  for (const name of NAMES) for (const face of FACES) {
    const [x, y, wide, high, start, top] = RIG_SHEETS.shades.views[shadeViewOf(name, face)], window = shadeWindow(name, face), { size, scale } = RIG_SHEETS.shades;
    assert.ok(Math.abs(start * window.x + window.y - x / size) < 1e-9);
    const end = start + Math.sign(window.x) * wide / scale;
    assert.ok(Math.abs(end * window.x + window.y - (x + wide) / size) < 1e-9);
    assert.ok(Math.abs(window.z - top * window.w - y / size) < 1e-9 && Math.abs(window.z - (top - high / scale) * window.w - (y + high) / size) < 1e-9);
  }
});

test('every lettering finds its picture for every company', () => {
  for (const name of NAMES) {
    assert.ok(RIG_MARKS[name].length <= MOST_MARKS);
    assert.equal(markRows(name).length, MOST_MARKS);
    for (const mark of RIG_MARKS[name]) {
      const { window, how, place } = markRow(mark);
      for (let company = 0; company < (name === 'bus' ? BUS_LINES : COMPANIES); company++) {
        const left = window.x + (how.y > 0 ? company % 2 * how.y : 0), top = window.y + (how.y > 0 ? Math.floor(company / 2) : company) * how.z;
        assert.ok(left >= 0 && top >= 0 && left + window.z <= 1 + 1e-9 && top + window.w <= 1 + 1e-9, `${name} ${mark.art} ${company}`);
      }
      assert.equal(Math.sign(place.z), mark.face === 'left' || mark.face === 'rear' ? -1 : 1);
    }
  }
});

test('the speed disc is one drawing for all', () => {
  assert.deepEqual(artWindow('disc').slice(4), [0, 0]);
});

test('every company and bus line has its inks', () => {
  assert.equal(RIG_INKS.cabs.length, COMPANIES);
  assert.ok(COMPANIES * 3 <= MOST_INKS && BUS_LINES * 6 <= MOST_INKS);
  for (const name of NAMES) assert.equal(inksOf(name).length, MOST_INKS);
  assert.equal(inksOf('truck')[4]?.getHex(), RIG_INKS.companies[1][1]);
});

test('the sheets exist before their pictures arrive', () => {
  assert.equal(rigSheets(), rigSheets());
});
