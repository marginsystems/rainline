import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { makeButton, moveIndex } from './dom.ts';

test('arrow keys, Home and End walk a list and wrap at both ends', () => {
  assert.equal(moveIndex('ArrowRight', 0, 3), 1);
  assert.equal(moveIndex('ArrowDown', 2, 3), 0);
  assert.equal(moveIndex('ArrowLeft', 0, 3), 2);
  assert.equal(moveIndex('Home', 2, 3), 0);
  assert.equal(moveIndex('End', 0, 3), 2);
  assert.equal(moveIndex('KeyA', 1, 3), null);
  assert.equal(moveIndex('ArrowRight', 0, 0), null);
});

test('a button carries its name and gives the keyboard back to the game after a press', () => {
  withFakeDom(() => {
    let presses = 0;
    const button = fake(makeButton({ className: 'plain', label: 'Settings', icon: 'settings' }, () => { presses++; }));
    button.focus();
    button.fire('click');
    assert.equal(presses, 1);
    assert.equal(button.focused, false);
    assert.equal(button.getAttribute('aria-label'), 'Settings');
  });
});
