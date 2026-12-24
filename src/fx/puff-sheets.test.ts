import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createPuffSheets, PUFF_SHEETS, puffSheets } from './puff-sheets.ts';

test('the smoke pictures are fetched once, however many kinds of smoke ask for them', async () => {
  const asked: string[] = [], sheets = createPuffSheets((_, url) => {
    asked.push(url);
    return { loaded: Promise.resolve(), sent: Promise.resolve() };
  });
  assert.deepEqual(asked, []);
  await Promise.all([sheets.load(), sheets.load()]);
  await sheets.load();
  assert.deepEqual(asked, [PUFF_SHEETS.light, PUFF_SHEETS.shade]);
});

test('smoke counts as ready only after both pictures are on the graphics card', async () => {
  let arrive = (): void => undefined, ready = false;
  const sent = new Promise<void>((resolve) => { arrive = resolve; }), sheets = createPuffSheets((_, url) => ({ loaded: Promise.resolve(), sent: url === PUFF_SHEETS.shade ? sent : Promise.resolve() }));
  const coming = sheets.load().then(() => { ready = true; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(ready, false);
  arrive();
  await coming;
  assert.equal(ready, true);
});

test('the pictures hold light, not colour, and the launch and the tyres share them', () => {
  const { light, shade } = puffSheets();
  assert.equal(puffSheets().light, light);
  for (const { colorSpace, flipY } of [light, shade]) assert.deepEqual([colorSpace, flipY], [THREE.NoColorSpace, false]);
});
