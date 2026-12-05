import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finishBoot, isEmbeddedFrame, type BootWindow } from './boot-flow.ts';

test('finishBoot keeps standalone windows on boot screen and skips straight to lobby with first-input unlock when framed', () => {
  const listeners = new Map<string, () => void>();
  const top: BootWindow & { parent?: unknown } = {
    parent: undefined,
    addEventListener(type, fn) { listeners.set(type, fn); },
  };
  top.parent = top;

  assert.equal(isEmbeddedFrame(top), false);
  let readyCalls = 0, lobbyCalls = 0, unlockCalls = 0;
  finishBoot(top, { setReady: () => { readyCalls++; } }, { unlock: () => { unlockCalls++; } }, () => { lobbyCalls++; }, false);
  assert.equal(readyCalls, 1);
  assert.equal(lobbyCalls, 0);
  assert.equal(listeners.size, 0);

  const framed: BootWindow = {
    parent: {},
    addEventListener(type, fn) { listeners.set(type, fn); },
  };
  assert.equal(isEmbeddedFrame(framed), true);
  finishBoot(framed, { setReady: () => { readyCalls++; } }, { unlock: () => { unlockCalls++; } }, () => { lobbyCalls++; }, false);
  assert.equal(readyCalls, 2);
  assert.equal(lobbyCalls, 1);
  assert.ok(listeners.has('pointerdown') && listeners.has('keydown'));
  listeners.get('pointerdown')?.();
  listeners.get('keydown')?.();
  assert.equal(unlockCalls, 1);
});
