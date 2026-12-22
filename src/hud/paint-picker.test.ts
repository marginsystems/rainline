import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createPaintPicker } from './paint-picker.ts';

const PAINTS = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `Paint ${i}`, swatch: i === 3 ? 'linear-gradient(90deg, #f00, #ff0)' : '#123456' }));

test('ten paints fit, and a swatch takes any background value', () => {
  withFakeDom(() => {
    const picker = createPaintPicker();
    picker.fill(PAINTS, 'p2');
    const swatches = fake(picker.element).byClass('paint-swatch');
    assert.equal(swatches.length, 10);
    assert.equal(swatches[3]?.children[0]?.styles.get('background'), 'linear-gradient(90deg, #f00, #ff0)');
    assert.equal(swatches[2]?.getAttribute('aria-checked'), 'true');
  });
});

test('a pick is told once, and the arrows walk the row', () => {
  withFakeDom(() => {
    const picker = createPaintPicker(), picked: string[] = [];
    picker.onPick((id) => picked.push(id));
    picker.fill(PAINTS, 'p0');
    const swatches = fake(picker.element).byClass('paint-swatch');
    swatches[4]?.fire('click');
    swatches[4]?.fire('click');
    swatches[4]?.fire('keydown', 'ArrowRight');
    assert.deepEqual(picked, ['p4', 'p5']);
  });
});

test('the same list is not drawn again, so its marker can animate', () => {
  withFakeDom(() => {
    const picker = createPaintPicker();
    picker.fill(PAINTS, 'p0');
    const first = fake(picker.element).byClass('paint-swatch')[0];
    picker.fill(PAINTS, 'p1');
    assert.equal(fake(picker.element).byClass('paint-swatch')[0], first);
    picker.fill([], undefined);
    assert.equal(fake(picker.element).classes.has('empty'), true);
  });
});
