import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createControls } from './input.ts';

function fakeWindow(): { target: Window; fire: (type: string, event?: Record<string, unknown>) => void } {
  const listeners = new Map<string, ((event: Record<string, unknown>) => void)[]>();
  const target = {
    addEventListener(type: string, listener: (event: Record<string, unknown>) => void) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
  } as unknown as Window;
  return {
    target,
    fire(type, event = {}) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
}

test('survives SecurityError from navigator.getGamepads and still reads keyboard state', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      getGamepads() {
        throw new DOMException('blocked', 'SecurityError');
      },
    },
  });
  try {
    const { target, fire } = fakeWindow();
    const controls = createControls(target);
    fire('keydown', { code: 'KeyW', repeat: false, preventDefault() {} });
    fire('keydown', { code: 'KeyA', repeat: false, preventDefault() {} });
    const state = controls.read();
    assert.equal(state.throttle, 1);
    assert.equal(state.steer, 1);
    fire('blur');
    assert.equal(controls.read().throttle, 0);
    assert.equal(controls.consume('KeyW'), false);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
  }
});

test('maps gamepad camera, radio, and look-back buttons cleanly', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const buttons = Array.from({ length: 16 }, () => ({ value: 0 }));
  const setButton = (index: number, value: number): void => {
    const entry = buttons[index];
    if (entry) entry.value = value;
  };
  setButton(5, 1);
  setButton(15, 1);
  setButton(14, 1);
  setButton(11, 1);
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      getGamepads() {
        return [{ connected: true, axes: [0], buttons }];
      },
    },
  });
  try {
    const { target } = fakeWindow();
    const controls = createControls(target);
    controls.read();
    assert.equal(controls.consume('KeyV'), true);
    assert.equal(controls.consume('KeyQ'), true);
    assert.equal(controls.consume('KeyE'), true);
    assert.equal(controls.look().back, true);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
  }
});
