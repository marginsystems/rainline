import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { arcPath, onCircle, shape } from './svg.ts';

const whole = (point: readonly number[]): number[] => point.map((value) => Math.round(value) + 0);

test('angles run clockwise from the top', () => {
  assert.deepEqual(whole(onCircle(0, 10)), [0, -10]);
  assert.deepEqual(whole(onCircle(90, 10)), [10, 0]);
  assert.deepEqual(whole(onCircle(180, 10)), [0, 10]);
});

test('an arc takes the short or long way round and either direction', () => {
  assert.match(arcPath(0, 90, 10), /^M0\.00 -10\.00A10 10 0 0 1 10\.00 /);
  assert.match(arcPath(-135, 135, 10), /A10 10 0 1 1 /);
  assert.match(arcPath(219, 141, 10), /A10 10 0 0 0 /);
});

test('a shape carries its attributes', () => {
  withFakeDom(() => {
    assert.equal(fake(shape('circle', { r: 4, class: 'dot' })).getAttribute('r'), '4');
  });
});
