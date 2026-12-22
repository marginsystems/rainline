import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createPauseMenu } from './pause-menu.ts';

test('the pause list offers the way back first and walks with the arrows', () => {
  withFakeDom(() => {
    const menu = createPauseMenu(), picked: string[] = [];
    menu.onPick((choice) => picked.push(choice));
    const buttons = fake(menu.element).all((element) => element.tag === 'button');
    assert.deepEqual(buttons.map((button) => button.textContent), ['Resume', 'Restart', 'Settings', 'Back to lobby']);
    menu.focus('resume');
    assert.equal(buttons[0]?.focused, true);
    buttons[0]?.fire('keydown', 'ArrowDown');
    assert.equal(buttons[1]?.focused, true);
    for (const button of buttons) button.fire('click');
    assert.deepEqual(picked, ['resume', 'restart', 'settings', 'lobby']);
  });
});
