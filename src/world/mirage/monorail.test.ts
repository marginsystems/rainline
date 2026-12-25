import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MONORAIL, windowBand } from './monorail.ts';

test('the windows of the train show their whole picture, with its top at the roof and its foot at the stripe', () => {
  const band = windowBand(), at = band.getAttribute('position'), uv = band.getAttribute('uv'), heights = Array.from({ length: at.count }, (_, i) => at.getY(i)), middle = (Math.min(...heights) + Math.max(...heights)) / 2;
  assert.ok(Math.max(...heights) - Math.min(...heights) > 1.5 && Math.max(...heights) < MONORAIL.body.tall);
  heights.forEach((height, i) => assert.equal(uv.getY(i), height > middle ? 1 : 0));
  for (const side of [-1, 1]) {
    const along = heights.map((_, i) => i).filter((i) => Math.sign(at.getX(i)) === side).map((i) => uv.getX(i));
    assert.deepEqual([Math.min(...along), Math.max(...along)], [0, 1]);
  }
});
