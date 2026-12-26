import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { controlLines, drawControls, LOBBY_HINTS, type CourseMoves } from './controls-list.ts';

test('the lobby shows the few keys that matter and settings lists the rest', () => {
  assert.ok(LOBBY_HINTS.length <= 4);
  const all = controlLines({ kicks: false, flies: false }).flatMap((entry) => entry.keys);
  for (const key of ['W', 'S', 'A', 'D', 'Space', 'Shift', 'R', 'H', 'Esc', 'P', 'V', 'T', 'G', 'Q', 'E', 'M', 'C', 'Mouse', 'Right click']) assert.ok(all.includes(key), key);
});

test('the barrel roll is listed only where there is a flight', () => {
  const rolls = (moves: CourseMoves): boolean => controlLines(moves).some(({ action }) => action === 'Barrel roll in flight');
  assert.deepEqual([rolls({ kicks: false, flies: true }), rolls({ kicks: false, flies: false }), rolls({ kicks: true, flies: false })], [true, false, false]);
});

test('no key is listed for two actions', () => {
  for (const moves of [{ kicks: false, flies: false }, { kicks: false, flies: true }, { kicks: true, flies: false }]) {
    const keys = controlLines(moves).flatMap((entry) => entry.keys);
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
