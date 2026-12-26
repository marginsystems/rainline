import assert from 'node:assert/strict';
import { test } from 'node:test';
import { craftUniforms } from './craft-light.ts';
import { createCraftTrail, TRAIL } from './craft-trail.ts';
import { createSeaTextures } from './sea-textures.ts';
import { buildSheets, crownLayers, runLayers, SHEET, SHEET_SHADERS, sheetGeometry } from './spray-sheet.ts';
import { SOURCE_COUNT } from './spray-shape.ts';

test('every source of the spray throws one sheet to each side, and no two are cut from the same piece', () => {
  const layers = runLayers();
  assert.equal(layers.length, SOURCE_COUNT * 2);
  for (const side of [-1, 1]) assert.deepEqual(layers.filter(([at]) => at === side).map(([, source]) => source), Array.from({ length: SOURCE_COUNT }, (_, i) => i));
  assert.equal(new Set(layers.map(([, , piece]) => ((piece ?? 0) % 1).toFixed(3))).size, layers.length);
  assert.equal(crownLayers().length, SHEET.crown.layers.length * 2);
});

test('a sheet is a whole grid without a gap', () => {
  const layers = runLayers(), geometry = sheetGeometry([4, 3], layers);
  assert.equal(geometry.getAttribute('position').count, 5 * 4);
  assert.equal(geometry.getIndex()?.count, 4 * 3 * 6);
  assert.equal(geometry.instanceCount, layers.length);
  assert.ok(Math.max(...(geometry.getIndex()?.array ?? [])) === 19);
});

test('every craft has its own sheets and the texts are whole', () => {
  const { running, crowns } = buildSheets(craftUniforms(createCraftTrail(), createSeaTextures()));
  assert.deepEqual([running.length, crowns.length], [TRAIL.bodies, TRAIL.bodies]);
  assert.equal(new Set([...running, ...crowns].map(({ material }) => material)).size, 2);
  for (const text of Object.values(SHEET_SHADERS)) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});
