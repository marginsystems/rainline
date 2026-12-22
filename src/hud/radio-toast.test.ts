import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createRadioToast } from './radio-toast.ts';

test('the song shows only when asked, and leaves by itself', () => {
  withFakeDom(() => {
    let leave: () => void = () => undefined;
    Object.assign(window, { setTimeout: (run: () => void) => { leave = run; return 1; } });
    const toast = createRadioToast(), element = fake(toast.element);
    assert.equal(element.classes.has('on'), false);
    toast.show();
    assert.equal(element.classes.has('on'), true);
    leave();
    assert.equal(element.classes.has('on'), false);
  });
});

test('with the radio off the station name stands alone', () => {
  withFakeDom(() => {
    const toast = createRadioToast();
    toast.setSong('Radio Off', '');
    assert.equal(fake(toast.element).byClass('radio-track')[0]?.children.at(-1)?.textContent, 'Radio Off');
    assert.equal(fake(toast.element).byClass('radio-station')[0]?.children.at(-1)?.textContent, '');
  });
});
