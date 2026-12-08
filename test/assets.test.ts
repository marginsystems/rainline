import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const PRIVATE_FOLDER = join('public', 'local');
const NOT_ASSETS = new Set(['.DS_Store']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (path === PRIVATE_FOLDER || NOT_ASSETS.has(name)) return [];
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const CREDITS_FOLDER = 'credits';
const creditPages = ['ASSETS.md', ...readdirSync(CREDITS_FOLDER).filter((name) => name.endsWith('.md')).map((name) => join(CREDITS_FOLDER, name))];
const listed = new Set(creditPages.flatMap((page) => [...readFileSync(page, 'utf8').matchAll(/`(public\/[^`]+\.[a-z0-9]+)`/g)].map((match) => match[1])));

test('every shipped file has a row in ASSETS.md or credits/', () => {
  for (const path of files('public')) assert.ok(listed.has(path), `${path} is not in ASSETS.md or credits/`);
});

test('ASSETS.md and credits/ list no file that is not shipped', () => {
  const shipped = new Set(files('public'));
  for (const path of listed) assert.ok(shipped.has(path ?? ''), `${path} is credited but not in public/`);
});
