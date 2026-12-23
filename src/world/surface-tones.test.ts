import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import sharp from 'sharp';
import { PLAIN, SURFACE_TONES, toneOf } from './surface-tones.ts';

const opened = (value: number): number => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const closed = (value: number): number => value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

test('the colour a surface wears while its picture is on the way is the average of that picture', async () => {
  for (const [url, tone] of Object.entries(SURFACE_TONES)) {
    const colour = /diff|colour|rooms/.test(url), { data, info } = await sharp(`public/${url}`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), pixels = data.length / info.channels;
    for (const channel of [0, 1, 2]) {
      let sum = 0;
      for (let i = info.channels > 2 ? channel : 0; i < data.length; i += info.channels) sum += colour ? opened((data[i] ?? 0) / 255) : (data[i] ?? 0) / 255;
      const average = (colour ? closed(sum / pixels) : sum / pixels) * 255, worn = tone >> (16 - channel * 8) & 255;
      assert.ok(Math.abs(average - worn) < 3, `${url} ${channel}: ${average.toFixed(1)} against ${worn}`);
    }
  }
});

test('every surface on the Mirage Coast has its own colour to start with, so none of them turns from grey', () => {
  const folder = 'src/world/mirage', source = readdirSync(folder).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts')).map((file) => readFileSync(`${folder}/${file}`, 'utf8')).join('\n');
  const sets = [...source.matchAll(/surfaceMaps\('(\w+)'/g)].flatMap(([, name]) => ['diff', 'nor_gl', 'rough'].map((kind) => `textures/${name}_${kind}.jpg`));
  const single = [...source.matchAll(/surfaceUrl\('(\w+)', '(\w+)'\)/g)].map(([, name, kind]) => `textures/${name}_${kind}.jpg`), named = [...source.matchAll(/tiledTexture\('([^']+)'/g)].map(([, url]) => url ?? '');
  assert.ok(sets.includes('textures/stucco_diff.jpg') && single.includes('textures/brick_diff.jpg') && named.length > 1);
  assert.deepEqual([...new Set([...sets, ...single, ...named])].filter((url) => !(url in SURFACE_TONES)), []);
});

test('an unknown picture starts flat and grey, never black', () => {
  assert.equal(toneOf('textures/new_nor_gl.jpg'), PLAIN.normal);
  assert.equal(toneOf('mirage/new/wall-normal.webp'), PLAIN.normal);
  assert.equal(toneOf('textures/new_diff.jpg'), PLAIN.other);
});
