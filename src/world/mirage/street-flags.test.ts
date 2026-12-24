import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { coarseLocator } from './ground-plan.ts';
import { SHOPS } from './shop-list.ts';
import { flagCell, flagOf, FLAGS, planFlags, STREET_FLAGS } from './street-flags.ts';

const track = buildTrack(MIRAGE_COAST), { shops } = planCity(track).street, quads = planFlags(shops), QUADS = 7, triple = (list: readonly number[], i: number): readonly [number, number, number] => [list[i * 3] ?? 0, list[i * 3 + 1] ?? 0, list[i * 3 + 2] ?? 0];

test('every lit sign belongs to a shop of the street and hangs only where that shop has light', () => {
  for (const { shops: names, word } of FLAGS) for (const name of names) assert.ok(SHOPS.some((shop) => shop.name === name), `${word} ${name}`);
  const lit = shops.filter(({ shop, open }) => open && shop.night !== 'shutter' && flagOf(shop.name) >= 0);
  assert.equal(quads.glows.length, lit.length * QUADS * 6);
  assert.ok(lit.length > 20);
  assert.ok(quads.glows.every((glow) => glow === 0 || glow === STREET_FLAGS.glow.open || glow === STREET_FLAGS.glow.display) && STREET_FLAGS.glow.open < 0.35);
});

test('a sign hangs over the pavement, higher than a head and clear of the road', () => {
  const locate = coarseLocator(track);
  for (let i = 0; i < quads.positions.length / 3; i++) {
    const [x, y, z] = triple(quads.positions, i), { lateral } = locate(x, z);
    assert.ok(y > 3.4 && y < 5.2 && lateral > 18.5, `${y.toFixed(2)} ${lateral.toFixed(2)}`);
  }
});

test('every face of a sign looks the way its light says', () => {
  for (let i = 0; i < quads.positions.length / 9; i++) {
    const [a, b, c, normal] = [triple(quads.positions, i * 3), triple(quads.positions, i * 3 + 1), triple(quads.positions, i * 3 + 2), triple(quads.normals, i * 3)], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    assert.ok((u[1] * v[2] - u[2] * v[1]) * normal[0] + (u[2] * v[0] - u[0] * v[2]) * normal[1] + (u[0] * v[1] - u[1] * v[0]) * normal[2] > 0, String(i));
  }
});

test('every sign has its own place on the sheet, and the signs stay out of the baked light', () => {
  assert.ok(FLAGS.length <= STREET_FLAGS.sheet.columns * STREET_FLAGS.sheet.rows);
  assert.equal(new Set(FLAGS.map((_, i) => flagCell(i).join(' '))).size, FLAGS.length);
  assert.ok(FLAGS.every((_, i) => flagCell(i).every((edge) => edge >= 0 && edge <= 1)));
  assert.match(readFileSync('tools/mirage-plan.ts', 'utf8'), /UNBAKED = \[[^\]]*STREET_FLAGS\.name/);
});
