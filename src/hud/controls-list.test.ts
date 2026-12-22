import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { controlLines, drawControls, LOBBY_HINTS } from './controls-list.ts';

test('the lobby shows the few keys that matter and settings lists the rest', () => {
  assert.ok(LOBBY_HINTS.length <= 4);
  const all = controlLines(false).flatMap((entry) => entry.keys);
  for (const key of ['W', 'S', 'A', 'D', 'Space', 'Shift', 'R', 'H', 'Esc', 'P', 'V', 'T', 'G', 'Q', 'E', 'M', 'C', 'Mouse', 'Right click']) assert.ok(all.includes(key), key);
});

test('no key is listed for two actions', () => {
  for (const kicks of [false, true]) {
    const keys = controlLines(kicks).flatMap((entry) => entry.keys);
    assert.equal(new Set(keys).size, keys.length);
  }
});

test('each line draws its keys as chips', () => {
  withFakeDom(() => {
    const list = fake(drawControls('keys', LOBBY_HINTS));
    assert.equal(list.children.length, LOBBY_HINTS.length);
    assert.deepEqual(list.byClass('key-chip').map((chip) => chip.textContent), ['WASD', 'Space', 'Shift', 'Esc']);
  });
});
