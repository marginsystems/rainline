import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { cacheStart } from './start-cache.ts';

test('only the packed bytes determine each startup URL, and the page stays revalidatable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rainline-cache-'));
  const car = 'models/strada.glb', phone = 'small/models/strada.glb', still = 'mirage/first/wide.webp';
  const read = (file: string): string => readFileSync(join(dir, file), 'utf8');
  function build(body: string): Map<string, string> {
    const files = new Map([[car, body], [phone, 'phone'], [still, 'picture']]);
    for (const [file, data] of files) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), data);
    }
    writeFileSync(join(dir, 'index.html'), `<head></head><img src="${still}">`);
    cacheStart(dir, [...files.keys()]);
    const page = read('index.html'), text = /id="start-files">([^<]+)/.exec(page)?.[1];
    assert.ok(text);
    const paths = new Map<string, string>(Object.entries(JSON.parse(text)));
    for (const [file, path] of paths) {
      assert.match(path, /^assets\/strada-[a-f0-9]+\.glb$/);
      assert.equal(read(path), files.get(file));
      assert.equal(read(file), files.get(file));
    }
    assert.equal(paths.size, 2);
    assert.doesNotMatch(page, /mirage\/first/);
    const src = /src="([^"]+)"/.exec(page)?.[1];
    assert.ok(src);
    assert.equal(read(src), 'picture');
    return paths;
  }
  const before = build('packed'), after = build('changed');
  assert.notEqual(before.get(car), after.get(car));
  assert.equal(before.get(phone), after.get(phone));
  assert.match(read('_headers'), /^\/assets\/\*\n  Cache-Control: public, max-age=\d+, immutable\n$/);
});
