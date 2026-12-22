import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createSegmented } from './segmented.ts';

const OPTIONS = [{ value: 'mph', label: 'mph' }, { value: 'kmh', label: 'km/h' }, { value: 'knots', label: 'kn', title: 'Knots' }] as const;

test('one option is checked and in the tab order, and a pick is told once', () => {
  withFakeDom(() => {
    const control = createSegmented(OPTIONS, 'mph', { label: 'Units' }), picked: string[] = [];
    control.onPick((value) => picked.push(value));
    const buttons = fake(control.element).byClass('segment');
    assert.deepEqual(buttons.map((button) => button.getAttribute('aria-checked')), ['true', 'false', 'false']);
    assert.deepEqual(buttons.map((button) => button.tabIndex), [0, -1, -1]);
    buttons[1]?.fire('click');
    buttons[1]?.fire('click');
    assert.deepEqual(picked, ['kmh']);
    assert.equal(control.value, 'kmh');
    assert.equal(fake(control.element).styles.get('--at'), '1');
    assert.equal(buttons[2]?.getAttribute('aria-label'), 'Knots');
  });
});

test('arrow keys move the choice and keep the key away from the car', () => {
  withFakeDom(() => {
    const control = createSegmented(OPTIONS, 'mph', { label: 'Units' });
    const buttons = fake(control.element).byClass('segment');
    const event = buttons[0]?.fire('keydown', 'ArrowLeft');
    assert.equal(control.value, 'knots');
    assert.equal(buttons[2]?.focused, true);
    assert.equal(event?.stopped, true);
    assert.equal(event?.prevented, true);
  });
});

test('a value outside the options leaves nothing checked', () => {
  withFakeDom(() => {
    const control = createSegmented(OPTIONS, null, { label: 'Units' });
    assert.equal(control.value, null);
    assert.equal(fake(control.element).classes.has('unset'), true);
    control.show('kmh');
    assert.equal(control.value, 'kmh');
    assert.equal(fake(control.element).classes.has('unset'), false);
  });
});
