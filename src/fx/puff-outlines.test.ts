import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { lerp, smoothstep } from '../../sim/math.ts';
import { FULL_OUTLINE, outlineCorners, PUFF_OUTLINES } from './puff-outlines.ts';
import { PUFF_SHEETS } from './puff-sheets.ts';
import { TYRE_SMOKE, wornShare } from './tyre-smoke.ts';

const SPARE = 0.06, LIKE = 1.04, HALF_WORN = 0.25, { billow, cells, cellShare, soft, wear, ragged, worn: WORN } = TYRE_SMOKE;
const area = (corners: [number, number][]): number => corners.reduce((sum, [x, y], i) => {
  const [toX, toY] = corners[(i + 1) % corners.length] ?? [x, y];
  return sum + (x * toY - toX * y) / 2;
}, 0);

test('the outline of a puff picture holds everything of it that can be seen, and little more', async () => {
  const { data, info } = await sharp(`public/${PUFF_SHEETS.pictures.softLight}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), wide = info.width / cells.across, tall = info.height / cells.down;
  assert.equal(PUFF_OUTLINES.edges.length, cells.across * cells.down);
  PUFF_OUTLINES.edges.forEach((edges, cell) => {
    const reach = edges.map(() => 0), left = (cell % cells.across) * wide, top = Math.floor(cell / cells.across) * tall;
    for (let row = 0; row < tall; row++) for (let column = 0; column < wide; column++) {
      const x = ((column + 0.5) / wide * 2 - 1) / cellShare, y = (1 - (row + 0.5) / tall * 2) / cellShare, cover = (data[((top + row) * info.width + left + column) * info.channels + 3] ?? 0) / 255;
      if (cover * (1 - smoothstep(soft.rim, 1, Math.hypot(x, y))) > PUFF_OUTLINES.shown) edges.forEach((_, side) => { reach[side] = Math.max(reach[side] ?? 0, x * Math.cos(side * Math.PI / 4) + y * Math.sin(side * Math.PI / 4)); });
    }
    edges.forEach((edge, side) => assert.ok(edge >= (reach[side] ?? 1) && edge <= (reach[side] ?? 0) + SPARE, `picture ${cell}, side ${side}: ${edge} for ${reach[side]}`));
  });
});

test('the outline of a worn puff draws in with the smoke, never through anything of it that can still be seen', async () => {
  const { data, info } = await sharp(`public/${PUFF_SHEETS.pictures.softLight}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), wide = info.width / cells.across, tall = info.height / cells.down, whole = area(outlineCorners(FULL_OUTLINE));
  assert.equal(PUFF_OUTLINES.worn.length, PUFF_OUTLINES.edges.length);
  const drawn = [0, 0.2, 0.35, 0.5, ragged + WORN].map((worn) => {
    const torn = worn + (billow.full - 1) * billow.tear;
    return PUFF_OUTLINES.edges.reduce((sum, edges, cell) => {
      const left = (cell % cells.across) * wide, top = Math.floor(cell / cells.across) * tall, close = PUFF_OUTLINES.worn[cell] ?? edges, fitted = edges.map((edge, side) => lerp(edge, close[side] ?? edge, wornShare(worn))), corners = outlineCorners(fitted);
      for (let row = 0; row < tall; row += 2) for (let column = 0; column < wide; column += 2) {
        const x = ((column + 0.5) / wide * 2 - 1) / cellShare, y = (1 - (row + 0.5) / tall * 2) / cellShare, cover = (data[((top + row) * info.width + left + column) * info.channels + 3] ?? 0) / 255 * (1 - smoothstep(soft.rim, 1, Math.hypot(x, y)));
        if (cover * smoothstep(torn - wear[0], torn + wear[1], cover) > PUFF_OUTLINES.shown) corners.forEach(([fromX, fromY], i) => {
          const [toX, toY] = corners[(i + 1) % corners.length] ?? [fromX, fromY];
          assert.ok((toX - fromX) * (y - fromY) - (toY - fromY) * (x - fromX) >= -0.006, `picture ${cell} worn ${worn}, side ${i} cuts ${x.toFixed(2)} ${y.toFixed(2)}`);
        });
      }
      return sum + area(corners) / whole / PUFF_OUTLINES.edges.length;
    }, 0);
  });
  assert.ok(drawn.every((share, i) => i === 0 || share <= (drawn[i - 1] ?? 0)) && (drawn[0] ?? 0) < 0.65 && (drawn.at(-1) ?? 1) < 0.4, drawn.map((share) => share.toFixed(2)).join(' '));
});

test('the puff pictures are listed from the thinnest to the fullest, each of them once', async () => {
  const { data, info } = await sharp(`public/${PUFF_SHEETS.pictures.softLight}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), wide = info.width / cells.across, tall = info.height / cells.down;
  const seen = Array.from({ length: cells.across * cells.down }, (_, cell) => {
    const left = (cell % cells.across) * wide, top = Math.floor(cell / cells.across) * tall;
    let sum = 0;
    for (let row = 0; row < tall; row++) for (let column = 0; column < wide; column++) {
      const cover = (data[((top + row) * info.width + left + column) * info.channels + 3] ?? 0) / 255;
      sum += cover * smoothstep(HALF_WORN - wear[0], HALF_WORN + wear[1], cover);
    }
    return sum / (wide * tall);
  });
  assert.deepEqual([...cells.thin, ...cells.full].sort((a, b) => a - b), seen.map((_, cell) => cell));
  const lists: readonly (readonly number[])[] = [cells.thin, cells.full];
  for (const list of lists) list.forEach((cell, i) => assert.ok(i === 0 || (seen[cell] ?? 0) * LIKE >= (seen[list[i - 1] ?? 0] ?? 1), `${list.map((each) => (seen[each] ?? 0).toFixed(3))}`));
});

test('every outline is a clean eight-sided shape inside the full one and saves a third of the work and more', () => {
  const full = area(outlineCorners(FULL_OUTLINE)), shares = PUFF_OUTLINES.edges.map((edges) => {
    const corners = outlineCorners(edges);
    corners.forEach(([x, y], i) => {
      const [nextX, nextY] = corners[(i + 1) % corners.length] ?? [x, y], [lastX, lastY] = corners[(i + 2) % corners.length] ?? [x, y];
      assert.ok((nextX - x) * (lastY - nextY) - (nextY - y) * (lastX - nextX) >= -1e-9 && Math.max(Math.abs(x), Math.abs(y)) <= 1 + 1e-9);
    });
    return area(corners) / full;
  });
  assert.ok(Math.abs(full - 8 * (Math.SQRT2 - 1)) < 1e-9);
  assert.ok(shares.every((share) => share < 0.75) && shares.reduce((sum, share) => sum + share, 0) / shares.length < 0.65, shares.map((share) => share.toFixed(2)).join(' '));
});
