import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const guide = readFileSync('REMIX.md', 'utf8');
const MADE_BY_THE_READER = /^(dist|dist-portal|dist\/remix|small|public\/remix|remix\/name\.glb|credits\/remix\.md|tools\/remix-pack\.ts|src\/world\/rival-cat\.ts|src\/audio\/meow\.ts)$/;
const FILE = /^(?:[\w.-]+\/)*(?:[\w*-]+\.)+(?:ts|md|json|html|css|webp|bin|glb)$|^(?:[\w.-]+\/)+$/;
const ROOTS = ['blender', 'cad', 'credits', 'dist', 'dist-portal', 'docs', 'licenses', 'public', 'sim', 'small', 'src', 'test', 'tools'];

const prose = guide.replace(/^```[\s\S]*?^```/gm, '');
const quoted = (text: string): string[] => [...text.matchAll(/`([^`]+)`/g)].map((found) => found[1] ?? '');
const inRepository = (path: string): boolean => !path.includes('/') || ROOTS.includes(path.split('/')[0] ?? '');
const paths = quoted(prose).filter((text) => FILE.test(text) && inRepository(text)).map((text) => text.replace(/\/$/, ''));
const rows = prose.split('\n').filter((line) => line.startsWith('| `')).map((line) => line.split('|').map((cell) => cell.trim()));

function starred(path: string): boolean {
  const [before = '', after = ''] = path.split('*');
  return ['ostro', 'ponente', 'libeccio'].every((name) => existsSync(`${before}${name}${after}`));
}

test('every file REMIX.md names exists', () => {
  assert.ok(paths.length > 40, `${paths.length} files found in REMIX.md`);
  for (const path of paths.filter((name) => !MADE_BY_THE_READER.test(name))) assert.ok(path.includes('*') ? starred(path) : existsSync(path), `REMIX.md names ${path}, which is not there`);
});

async function holds(file: string, name: string): Promise<boolean> {
  let value: unknown = await import(pathToFileURL(resolve(file)).href);
  for (const key of name.split('.')) value = typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
  return value !== undefined;
}

test('every value in the table of numbers is in the file beside it', async () => {
  const values = rows.flatMap(([, names = '', files = '']) => quoted(names).map((name) => ({ name, files: quoted(files) })));
  assert.ok(values.length > 30, `${values.length} values found in REMIX.md`);
  for (const { name, files } of values) {
    const found = await Promise.all(files.map((file) => holds(file, name)));
    assert.ok(found.includes(true), `REMIX.md names ${name}, which is not in ${files.join(' or ')}`);
  }
});

const declares = (source: string, name: string): boolean => new RegExp(`^(?:export )?(?:async )?(?:const|let|function|class|interface|type) ${name}\\b`, 'm').test(source);

test('every name REMIX.md places in a file is declared in that file', async () => {
  const places = [...prose.matchAll(/`([A-Za-z_][\w.]*)`(?: and `([A-Za-z_]\w*)`)? in `([\w/.-]+\.(?:ts|css))`/g)];
  assert.ok(places.length > 15, `${places.length} places found in REMIX.md`);
  for (const [, first = '', second, file = ''] of places) {
    const source = readFileSync(file, 'utf8');
    for (const name of [first, second]) if (name) assert.ok(name.includes('.') ? await holds(file, name) : declares(source, name), `REMIX.md looks for ${name} in ${file}`);
  }
});

test('the lines the worked example changes are still in the game', () => {
  const block = /^```diff\n([\s\S]*?)^```/m.exec(guide)?.[1] ?? '';
  let file = '', checked = 0;
  for (const line of block.split('\n')) {
    if (line.startsWith('# ')) file = line.slice(2);
    if (!/^[ -]./.test(line)) continue;
    const wanted = line.slice(1), text = wanted.replaceAll('…', ''), source = readFileSync(file, 'utf8');
    assert.ok(wanted.includes('…') ? source.split(text).length === 2 : source.split('\n').includes(text), `the example in REMIX.md changes a line that is no longer in ${file}: ${line}`);
    checked++;
  }
  assert.ok(checked > 8, `${checked} lines checked`);
});
