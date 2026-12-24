import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFreshPress, type FreshPress } from './fresh-press.ts';

type Kind = 'pointerdown' | 'pointerup' | 'pointercancel';

function bench(): { readonly press: FreshPress; say(kind: Kind, pointerId: number): void } {
  const heard = new Map<string, (event: { pointerId: number }) => void>();
  const page = { addEventListener: (kind: string, listener: (event: { pointerId: number }) => void) => { heard.set(kind, listener); } } as unknown as Window;
  return { press: createFreshPress(page), say(kind, pointerId) { heard.get(kind)?.({ pointerId }); } };
}

test('a finger that was down before the panel opened presses nothing as it lifts, and the next touch does', () => {
  const { press, say } = bench();
  say('pointerdown', 4);
  press.begin();
  say('pointerup', 4);
  assert.equal(press.take(), false);
  say('pointerdown', 5);
  say('pointerup', 5);
  assert.equal(press.take(), true);
});

test('a second finger presses while the first one still rests on the glass', () => {
  const { press, say } = bench();
  say('pointerdown', 4);
  press.begin();
  say('pointerdown', 5);
  say('pointerup', 5);
  assert.equal(press.take(), true);
  say('pointerdown', 6);
  say('pointerup', 4);
  assert.equal(press.take(), false);
  say('pointerup', 6);
  assert.equal(press.take(), true);
});

test('a finger that left the glass before the panel opened leaves nothing behind', () => {
  const { press, say } = bench();
  say('pointerdown', 4);
  say('pointercancel', 4);
  press.begin();
  assert.equal(press.take(), true);
});

test('a finger the browser takes away sends no click, so the next key press counts', () => {
  const { press, say } = bench();
  say('pointerdown', 4);
  press.begin();
  say('pointercancel', 4);
  assert.equal(press.take(), true);
  say('pointerdown', 5);
  press.begin();
  say('pointerdown', 6);
  say('pointercancel', 5);
  say('pointerup', 6);
  assert.equal(press.take(), true);
});

test('a mouse keeps its number: held at the start it presses nothing, clicked again it does', () => {
  const { press, say } = bench();
  say('pointerdown', 1);
  press.begin();
  say('pointerdown', 1);
  say('pointerup', 1);
  assert.equal(press.take(), true);
});

test('a press without a pointer, from a key or a screen reader, always counts', () => {
  const { press, say } = bench();
  press.begin();
  assert.equal(press.take(), true);
  say('pointerdown', 4);
  press.begin();
  say('pointerup', 4);
  assert.deepEqual([press.take(), press.take()], [false, true]);
});
