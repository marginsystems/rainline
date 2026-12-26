import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createWayHints, WAY_WORDS } from './way-hints.ts';

test('the fork hint names both ways, marks the side the car is on and keeps it while it fades', () => {
  withFakeDom(() => {
    const hints = createWayHints(false), fork = fake(hints.element).byClass('fork')[0];
    assert.equal(fork?.classes.has('on'), false);
    hints.write('left', false);
    assert.equal(fork?.classes.has('on'), true);
    assert.equal(fork?.dataset['side'], 'left');
    assert.deepEqual(fork?.byClass('fork-side').map((side) => side.textContent), [WAY_WORDS.left, WAY_WORDS.right]);
    hints.write('right', false);
    assert.equal(fork?.dataset['side'], 'right');
    hints.write(null, false);
    assert.equal(fork?.classes.has('on'), false);
    assert.equal(fork?.dataset['side'], 'right');
  });
});

test('the tip names the control the player has', () => {
  withFakeDom(() => {
    for (const touch of [false, true]) {
      const hints = createWayHints(touch), tip = fake(hints.element).byClass('tip')[0];
      hints.write(null, true);
      assert.equal(tip?.classes.has('on'), true);
      assert.match(tip?.textContent ?? '', touch ? /Drift/ : /Space/);
    }
  });
});
