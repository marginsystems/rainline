import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createTrackPicker } from './track-picker.ts';

const OPTIONS = [{ id: 'city', name: 'Midnight Loop' }, { id: 'mirage', name: 'Mirage Coast' }];
const COURSE = { outline: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }], metres: 3009 };

test('a card names its course, shows its length and asks only for a change', () => {
  withFakeDom(() => {
    const picker = createTrackPicker(OPTIONS, 'city', (id) => (id === 'city' ? COURSE : null)), asked: string[] = [];
    picker.onChange((id) => asked.push(id));
    const buttons = fake(picker.element).byClass('track-option');
    assert.deepEqual(buttons.map((button) => button.textContent), ['Midnight Loop', 'Mirage Coast']);
    assert.match(fake(picker.element).byClass('track-length')[0]?.textContent ?? '', /1\.9 mi/);
    assert.equal(fake(picker.element).byClass('track-length').length, 1);
    buttons[0]?.fire('click');
    buttons[1]?.fire('click');
    assert.deepEqual(asked, ['mirage']);
    assert.equal(buttons[1]?.getAttribute('aria-pressed'), 'false');
    picker.setCurrent('mirage');
    assert.equal(buttons[1]?.getAttribute('aria-pressed'), 'true');
  });
});
