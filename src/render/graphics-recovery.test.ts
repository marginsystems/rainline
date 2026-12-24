import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RECOVERY, recoverGraphics } from './graphics-recovery.ts';

function player(storage = true): { readonly canvas: EventTarget; readonly restart: () => boolean; readonly wait: (time: number) => void; readonly loads: () => number } {
  const canvas = new EventTarget(), kept = new Map<string, string>();
  const opened = 1_000_000;
  let now = opened, loads = 0;
  recoverGraphics(canvas, {
    now: () => now, age: () => now - opened, read: (key) => kept.get(key) ?? null, reload: () => { loads++; },
    write: (key, value) => { if (storage) kept.set(key, value); return storage; },
  });
  return {
    canvas, loads: () => loads, wait: (time) => { now += time; },
    restart() {
      const lost = new Event('webglcontextlost', { cancelable: true });
      canvas.dispatchEvent(lost);
      canvas.dispatchEvent(new Event('webglcontextrestored'));
      return lost.defaultPrevented;
    },
  };
}

test('when the graphics come back after a crash the game starts afresh by itself', () => {
  const { restart, loads } = player();
  assert.equal(restart(), true, 'the browser is asked to bring the graphics back');
  assert.equal(loads(), 1);
});

test('graphics that crash again and again never send the page round in circles', () => {
  const { restart, wait, loads } = player();
  restart();
  wait(RECOVERY.apart / 4);
  restart();
  assert.equal(loads(), 1);
  wait(RECOVERY.apart);
  restart();
  assert.equal(loads(), 2);
});

test('a page that may not store anything only starts afresh once it has run for a while', () => {
  const { restart, wait, loads } = player(false);
  restart();
  assert.equal(loads(), 0, 'it might be the crash it has just reloaded for');
  wait(RECOVERY.apart);
  restart();
  assert.equal(loads(), 1);
});
