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

test('countersteering responds to the latest press without waiting for the old key to lift', () => {
  const { target, fire } = fakeWindow(), controls = createControls(target);
  const press = (code: string, repeat = false): void => fire('keydown', { code, repeat, preventDefault() {} });
  press('KeyA');
  press('ArrowRight');
  press('KeyA', true);
  assert.equal(controls.read().steer, -1);
  press('ArrowLeft');
  assert.equal(controls.read().steer, 1);
  fire('keyup', { code: 'ArrowLeft' });
  assert.equal(controls.read().steer, -1);
  fire('keyup', { code: 'ArrowRight' });
  assert.equal(controls.read().steer, 1);
  fire('blur');
  assert.equal(controls.read().steer, 0);
});

test('the stick makes finer corrections near centre and keeps full lock and independent pedals', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), axes = [0];
  const buttons = Array.from({ length: 8 }, (_, i) => ({ value: i === 7 ? 0.6 : 0 }));
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [{ connected: true, axes, buttons }] } });
  try {
    const controls = createControls(fakeWindow().target);
    const steer = (value: number): number => {
      axes[0] = value;
      return controls.read().steer;
    };
    assert.equal(steer(0.12), 0);
    assert.equal(steer(-0.1), 0);
    const halfway = steer(-0.56);
    assert.ok(halfway > 0.35 && halfway < 0.45);
    assert.equal(steer(0.56), -halfway);
    assert.equal(steer(-1), 1);
    assert.equal(steer(1), -1);
    controls.hold('ArrowLeft');
    assert.equal(controls.read().steer, 1);
    controls.release('ArrowLeft');
    assert.equal(controls.read().steer, -1);
    assert.equal(controls.read().throttle, 0.6);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else Reflect.deleteProperty(globalThis, 'navigator');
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
