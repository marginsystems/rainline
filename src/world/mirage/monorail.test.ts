import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MONORAIL, SHELL, SHELL_NOISE, windowBand } from './monorail.ts';

test('the windows of the train show their whole picture, with its top at the roof and its foot at the stripe', () => {
  const band = windowBand(), at = band.getAttribute('position'), uv = band.getAttribute('uv'), heights = Array.from({ length: at.count }, (_, i) => at.getY(i)), middle = (Math.min(...heights) + Math.max(...heights)) / 2;
  assert.ok(Math.max(...heights) - Math.min(...heights) > 1.5 && Math.max(...heights) < MONORAIL.body.tall);
  heights.forEach((height, i) => assert.equal(uv.getY(i), height > middle ? 1 : 0));
  for (const side of [-1, 1]) {
    const along = heights.map((_, i) => i).filter((i) => Math.sign(at.getX(i)) === side).map((i) => uv.getX(i));
    assert.deepEqual([Math.min(...along), Math.max(...along)], [0, 1]);
  }
});

test('the dirt and the joints of the train are written as shader numbers and lie on its shell', () => {
  const text = SHELL_NOISE + SHELL, { soot, joint, band, body, long, window: { bays } } = MONORAIL;
  assert.doesNotMatch(text, /NaN|undefined|Infinity/);
  assert.doesNotMatch(text, /(?<![\w.])\d+(?![\w.])/);
  assert.ok(soot.skirt[0] < soot.skirt[1] && soot.sill[1] < soot.sill[0] && soot.eave[0] < soot.eave[1] && soot.eave[1] < body.tall && band[0] < band[1]);
  for (const [i, door] of joint.doors.entries()) assert.ok(Math.abs(door - (0.5 - (1.5 + i * 4) / bays) * long * 0.97) < 0.1, `${door}`);
});
