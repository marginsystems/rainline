import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createControls, keyBelongsToControl } from './input.ts';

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

test('a focused button keeps Enter, Space and the arrows, and the game keeps every other key', () => {
  class StubElement {
    readonly control: boolean;
    constructor(control: boolean) { this.control = control; }
    closest(): StubElement | null { return this.control ? this : null; }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Element');
  Object.defineProperty(globalThis, 'Element', { configurable: true, value: StubElement });
  try {
    const button = new StubElement(true) as unknown as EventTarget, page = new StubElement(false) as unknown as EventTarget;
    for (const code of ['Enter', 'Space', 'ArrowLeft']) {
      assert.equal(keyBelongsToControl(code, button), true, code);
      assert.equal(keyBelongsToControl(code, page), false, code);
    }
    assert.equal(keyBelongsToControl('Escape', button), false);
    assert.equal(keyBelongsToControl('KeyW', button), false);
    assert.equal(keyBelongsToControl('Enter', undefined), false);
  } finally {
    if (original) Object.defineProperty(globalThis, 'Element', original);
    else Reflect.deleteProperty(globalThis, 'Element');
  }
});

test('a menu reads the pad: the arrows or the stick go left and right, the first button presses', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), buttons = Array.from({ length: 16 }, () => ({ value: 0 })), axes = [0];
  const press = (index: number, value: number): void => { const button = buttons[index]; if (button) button.value = value; };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [{ connected: true, axes, buttons }] } });
  try {
    const controls = createControls(fakeWindow().target);
    assert.deepEqual(controls.menu(), { across: 0, press: false });
    press(15, 1);
    assert.deepEqual(controls.menu(), { across: 1, press: false });
    press(15, 0);
    axes[0] = -0.8;
    press(0, 1);
    assert.deepEqual(controls.menu(), { across: -1, press: true });
    axes[0] = 0.2;
    assert.equal(controls.menu().across, 0);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
  }
});
