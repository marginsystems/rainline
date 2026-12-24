import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createStartButton } from './start-button.ts';

test('the button fills while the game loads, and only then takes a press', () => {
  withFakeDom(() => {
    let races = 0;
    const button = createStartButton(() => { races++; }), element = fake(button.element), shares = element.byClass('start-share');
    button.setShare(0.437);
    assert.deepEqual([element.disabled, element.styles.get('--share'), shares.map(({ textContent }) => textContent)], [true, '0.437', ['43%', '43%']]);
    button.setReady('Race');
    assert.deepEqual([element.disabled, element.styles.get('--share'), element.getAttribute('aria-label')], [false, '1.000', 'Race']);
    element.fire('click');
    assert.equal(races, 1);
  });
});

test('both faces of the button always carry the same words, and only one is read out', () => {
  withFakeDom(() => {
    const button = createStartButton(() => undefined), element = fake(button.element);
    button.setReady('Race');
    button.setReady(null);
    const words = element.byClass('start-label').map((label) => label.children.at(-1)?.textContent);
    assert.deepEqual(words, ['Loading', 'Loading']);
    assert.deepEqual(element.byClass('start-share').map(({ textContent }) => textContent), ['', ''], 'a change of course has no share to show');
    assert.equal(element.byClass('start-fill')[0]?.getAttribute('aria-hidden'), 'true');
  });
});
