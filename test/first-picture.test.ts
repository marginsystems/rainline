import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { CHASE } from '../src/camera/chase-camera.ts';

const MOST_BYTES = 420_000;
const page = readFileSync('index.html', 'utf8');
const picture = /<picture>[\s\S]*?<\/picture>/.exec(page)?.[0] ?? '';

test('the page shows the opening view of Mirage Coast while the world loads', () => {
  const files = [...picture.matchAll(/(?:src|srcset)="([^"]+)"/g)].map((found) => found[1]);
  assert.deepEqual(files, ['mirage/first/upright.webp', 'mirage/first/wide.webp']);
  for (const file of files) assert.ok(statSync(`public/${file}`).size < MOST_BYTES, `${file} is too heavy for a first picture`);
});

test('the still sits under the game and leaves once the live picture covers it', () => {
  assert.ok(page.indexOf('<picture>') < page.indexOf('<canvas id="game">'));
  assert.match(readFileSync('src/styles/hud.css', 'utf8'), /body\[data-scene='shown'\] \.first-picture \{ visibility: hidden; \}/);
});

test('upright screens get the still taken with the upright menu camera', () => {
  assert.notEqual(CHASE.uprightOrbitRadius, CHASE.orbitRadius);
  assert.match(picture, /<source media="not all and \(min-aspect-ratio: 1 \/ 1\)" srcset="mirage\/first\/upright\.webp" \/>/);
});

function sizeOf(file: string): readonly [number, number] {
  const bytes = readFileSync(`public/${file}`);
  assert.equal(bytes.toString('latin1', 12, 16), 'VP8 ');
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

test('the stills are as wide as the widest common window of their kind, so they line up with the game', () => {
  const [wide, tall] = sizeOf('mirage/first/wide.webp'), [narrow, high] = sizeOf('mirage/first/upright.webp');
  assert.ok(wide / tall >= 21 / 9);
  assert.ok(narrow / high >= 3 / 4 && narrow < high);
});

test('the letters are asked for together with the page, so the title never stands in another font first', () => {
  const styles = readFileSync('src/styles/tokens.css', 'utf8'), faces = [...styles.matchAll(/url\('\.\/(fonts\/[^']+)'\)/g)].map((found) => found[1] ?? '');
  assert.equal(faces.length, 2);
  for (const face of faces) assert.ok(page.includes(`<link rel="preload" href="/src/styles/${face}" as="font" type="font/woff2" crossorigin />`), face);
  assert.doesNotMatch(styles, /font-display: swap/);
});
