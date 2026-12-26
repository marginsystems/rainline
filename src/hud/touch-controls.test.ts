import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCraft, stepPlane } from '../../sim/mirage/craft.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { FakeElement, withFakeDom } from '../../test/fake-dom.ts';
import { createControls } from '../input.ts';
import { createTouchControls, touchLayout } from './touch-controls.ts';

test('touch buttons drive the car through the keyboard codes', () => {
  const codes = touchLayout(false).map((button) => button.code);
  for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'Escape', 'KeyR', 'KeyV']) assert.ok(codes.includes(code), code);
  assert.equal(new Set(codes).size, codes.length);
});

test('kicks only appear in Beaver Run and fire once per press', () => {
  assert.ok(!touchLayout(false).some((button) => button.cluster === 'kick'));
  const kicks = touchLayout(true).filter((button) => button.cluster === 'kick');
  assert.deepEqual(kicks.map((button) => button.code), ['KeyZ', 'KeyC']);
  assert.ok(kicks.every((button) => button.action === 'tap'));
});

test('steering, throttle and brake are held, menu actions are tapped', () => {
  for (const button of touchLayout(true)) {
    const held = button.cluster === 'steer' || button.cluster === 'drive';
    assert.equal(button.action, held ? 'hold' : 'tap', button.label);
  }
});

function touchRig() {
  const controls = createControls(window), buttons = new Map<FakeElement, EventTarget>();
  let hit: FakeElement | null = null;
  Object.assign(document, {
    elementFromPoint: () => hit,
    createElement(tag: string) {
      const element = new FakeElement(tag);
      if (tag !== 'button') return element;
      const events = new EventTarget();
      buttons.set(element, events);
      return Object.assign(element, {
        setPointerCapture() {},
        closest: () => element,
        addEventListener: events.addEventListener.bind(events),
      });
    },
  });
  createTouchControls(controls, false);
  function button(label: string) {
    for (const [element, events] of buttons) if (element.getAttribute('aria-label') === label) return { element, events };
    throw new Error(`Missing touch button ${label}`);
  }
  function fire(label: string, type: string, pointerId: number, over?: string): void {
    hit = over ? button(over).element : null;
    button(label).events.dispatchEvent(Object.assign(new Event(type), { pointerId }));
  }
  const down = () => [...buttons.keys()].filter((element) => element.classes.has('down')).map((element) => element.getAttribute('aria-label'));
  return { controls, down, fire };
}

test('two thumbs on Drift and an arrow turn the plane over, each arrow to its own side', () => withFakeDom(() => {
  for (const [arrow, side] of [['Steer left', 1], ['Steer right', -1]] as const) {
    const { controls, fire } = touchRig(), craft = createCraft(), place = { along: SKY.leaps + 100, lateral: 0, speed: 60, drift: 0 };
    craft.kind = 'plane';
    craft.lead = craft.parts.wings = 1;
    fire('Drift', 'pointerdown', 1);
    stepPlane(craft, place, 0, controls.read(), false, 1 / 60);
    assert.equal(craft.spin, 0, 'Drift alone does nothing in the air');
    fire(arrow, 'pointerdown', 2);
    stepPlane(craft, place, 0, controls.read(), false, 1 / 60);
    assert.equal(Math.sign(craft.spin), side, arrow);
    fire(arrow, 'pointerup', 2);
    fire('Drift', 'pointerup', 1);
    assert.deepEqual([controls.read().steer, controls.read().handbrake], [0, false], 'both thumbs lift again');
  }
}));

test('sliding across the steering buttons changes direction while gas stays held', () => {
  withFakeDom(() => {
    const { controls, down, fire } = touchRig();
    fire('Gas', 'pointerdown', 1);
    fire('Steer left', 'pointerdown', 2);
    fire('Steer left', 'pointermove', 2);
    assert.equal(controls.read().steer, 1);
    fire('Steer left', 'pointermove', 2, 'Steer right');
    assert.equal(controls.read().steer, -1);
    assert.deepEqual(down(), ['Steer right', 'Gas']);
    fire('Steer left', 'pointermove', 2, 'Brake');
    assert.equal(controls.read().brake, 0);
    fire('Steer left', 'pointercancel', 2);
    fire('Steer left', 'lostpointercapture', 2);
    fire('Steer left', 'pointermove', 2, 'Steer right');
    assert.equal(controls.read().steer, 0);
    assert.equal(controls.read().throttle, 1);
    assert.deepEqual(down(), ['Gas']);
    fire('Gas', 'pointerup', 1);
    assert.equal(controls.read().throttle, 0);
  });
});

test('when two fingers meet on a button, it stays active until the last finger lifts', () => {
  withFakeDom(() => {
    const { controls, down, fire } = touchRig();
    fire('Steer left', 'pointerdown', 1);
    fire('Steer right', 'pointerdown', 2);
    assert.equal(controls.read().steer, -1);
    fire('Steer right', 'pointermove', 2, 'Steer left');
    fire('Steer left', 'pointerup', 1);
    assert.deepEqual(down(), ['Steer left']);
    assert.equal(controls.read().steer, 1);
    fire('Steer right', 'lostpointercapture', 2);
    assert.equal(controls.read().steer, 0);
    assert.deepEqual(down(), []);
  });
});
