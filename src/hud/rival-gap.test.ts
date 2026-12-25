import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createRivalGap, gapText, rivalToWatch } from './rival-gap.ts';

const field = [{ seat: 0, distance: 316 }, { seat: 1, distance: 277 }, { seat: 2, distance: 287 }];

test('the driver sees the next place to fight for, or the closest pursuer in the lead', () => {
  assert.deepEqual([1, 2, 3, 4].map((place) => rivalToWatch(field, place)?.seat), [0, 0, 2, 1]);
  assert.deepEqual(field.map((car) => car.seat), [0, 1, 2]);
  assert.equal(rivalToWatch([], 1), null);
});

test('race distances use the selected units and respect the overtake margin', () => {
  assert.equal(gapText(15.24, 'mph'), '50 ft ahead');
  assert.equal(gapText(-15.24, 'kmh'), '15 m behind');
  assert.equal(gapText(-2, 'mph'), 'Alongside');
  assert.equal(gapText(1200, 'kmh'), '1.2 km ahead');
});

test('a changing position updates the named rival and time trial hides the gap', () => {
  withFakeDom(() => {
    const gap = createRivalGap(), element = fake(gap.element);
    gap.write(field, 3, 282, 'kmh');
    assert.equal(element.classes.has('on'), true);
    assert.match(element.textContent, /Ponente5 m ahead/);
    gap.write(field, 1, 326, 'kmh');
    assert.match(element.textContent, /Ostro10 m behind/);
    gap.write([], 1, 330, 'kmh');
    assert.equal(element.classes.has('on'), false);
  });
});
