import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createRunPicker, runOf, startText } from './run-picker.ts';

test('a race is the first choice, and only a stored time trial changes that', () => {
  assert.deepEqual([null, 'race', 'nonsense', 'trial'].map(runOf), ['race', 'race', 'race', 'trial']);
  assert.deepEqual([startText(null), startText('race'), startText('trial')], ['Race', 'Race', 'Drive']);
});

test('a course with rivals shows the stored choice from the first moment, asleep until the road is there', () => {
  withFakeDom(() => {
    const runs = createRunPicker('trial'), root = fake(runs.element);
    assert.deepEqual([root.classes.has('empty'), root.inert], [false, true]);
    assert.deepEqual(root.byClass('segment').map((segment) => segment.getAttribute('aria-checked')), ['false', 'true']);
    runs.show('trial');
    assert.deepEqual([root.classes.has('empty'), root.inert], [false, false]);
  });
});

test('the choice folds away on courses without rivals', () => {
  withFakeDom(() => {
    const runs = createRunPicker(), root = fake(runs.element), picked: string[] = [];
    runs.onPick((run) => { picked.push(run); });
    assert.equal(root.classes.has('empty'), true);
    assert.equal(root.inert, true);
    runs.show('race');
    assert.equal(root.classes.has('empty'), false);
    assert.equal(root.inert, false);
    root.byClass('segment')[1]?.fire('click');
    assert.deepEqual(picked, ['trial']);
    runs.show(null);
    assert.equal(root.classes.has('empty'), true);
  });
});
