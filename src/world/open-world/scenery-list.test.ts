import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const FOLDER = join('src', 'world', 'open-world', 'scenery');

test('every file in the scenery folder exports one scenery', () => {
  const files = readdirSync(FOLDER).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));
  assert.ok(files.length > 0);
  for (const name of files) {
    const source = readFileSync(join(FOLDER, name), 'utf8');
    assert.match(source, /^export const scenery: Scenery = /m, name);
  }
});
