import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HULL_SIDES } from '../sim/world/hulls.ts';
import { FLEET } from '../src/world/rival-fleet.ts';
import { fitPieces, hullFiles, measureFile, misfit, outlineOf, type Point } from './hulls.ts';

const LIMIT = { outside: 0.0155, inside: 0.0035, tall: 0.001, pieces: 7 } as const;

test('a round nose on a straight body is measured where it is widest and fitted with a few convex pieces', () => {
  const ring = Array.from({ length: 64 }, (_, i): Point => {
    const angle = i / 64 * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle) + (Math.sin(angle) > 0 ? 1.4 : -1.4)];
  });
  const position = ring.flatMap(([across, along]) => [across, 0.3, along, across, 0.8, along]), index = ring.flatMap((_, i) => {
    const a = i * 2, b = (i + 1) % ring.length * 2;
    return [a, a + 1, b, b, a + 1, b + 1];
  });
  const outline = outlineOf([{ position, index, stride: 3, scale: 1 }]), fitted = fitPieces(outline), { outside, inside } = misfit(fitted, outline);
  assert.ok(Math.abs((outline.half[-outline.from] ?? 0) - 1) < 0.01 && Math.abs(outline.front - 2.4) < 1e-6 && Math.abs(outline.rear + 2.4) < 1e-6);
  assert.ok(fitted.length <= LIMIT.pieces && outside < LIMIT.outside && inside < LIMIT.inside, `${fitted.length} ${outside} ${inside}`);
});

test('every car on the road has an outline that follows its model file', async () => {
  const files = hullFiles();
  assert.deepEqual([...files.keys()].sort(), Object.keys(HULL_SIDES).sort(), 'run tools/hulls.ts again');
  for (const { id } of FLEET) assert.ok(files.has(id), id);
  for (const [id, file] of files) {
    const stored = HULL_SIDES[id], outline = await measureFile(file);
    assert.ok(stored, id);
    const pieces = stored.sides.map((side) => side.map(([across, along]): Point => [across / 1000, along / 1000])), { outside, inside } = misfit(pieces, outline);
    assert.ok(pieces.length <= LIMIT.pieces && Math.abs(outline.tall - stored.tall / 1000) < LIMIT.tall, `${id}: ${pieces.length} pieces, ${outline.tall} tall`);
    assert.ok(outside < LIMIT.outside && inside < LIMIT.inside, `${id}: ${outside * 1000} mm outside, ${inside * 1000} mm inside`);
  }
});
