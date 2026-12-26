import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createCallouts } from './callouts.ts';

test('the drift callout is up only while a drift runs in a race', () => {
  withFakeDom(() => {
    const callouts = createCallouts(false), drift = fake(callouts.element).byClass('drift')[0];
    callouts.write({ driftPoints: 1240.4, driftMultiplier: 3, driftActive: true }, true);
    assert.equal(drift?.classes.has('on'), true);
    assert.equal(drift?.byClass('drift-points')[0]?.textContent, '1,240');
    callouts.write({ driftPoints: 1240.4, driftMultiplier: 3, driftActive: true }, false);
    assert.equal(drift?.classes.has('on'), false);
  });
});

test('the wrong way line names the control the player has', () => {
  withFakeDom(() => {
    assert.match(fake(createCallouts(true).element).byClass('wrong-way')[0]?.textContent ?? '', /Tap reset/);
    assert.match(fake(createCallouts(false).element).byClass('wrong-way')[0]?.textContent ?? '', /Press R/);
  });
});

test('a toast carries its tone', () => {
  withFakeDom(() => {
    const callouts = createCallouts(false);
    callouts.toast('Best lap', 'best');
    assert.equal(fake(callouts.element).byClass('toast')[0]?.dataset['tone'], 'best');
  });
});

test('a hint handed in is a row of its own under the calls', () => {
  withFakeDom(() => {
    const hint = document.createElement('div'), rows = fake(createCallouts(false, hint).element).children;
    assert.equal(rows.at(-1), fake(hint));
    assert.equal(rows.at(-2)?.classes.has('toast'), true);
  });
});

test('where the calls hang on the right edge a new call stands there at once and does not shift when the old one leaves', () => {
  const small = (file: string): string => /\(orientation: landscape\) and \(max-width: 600px\) \{([\s\S]*?)\n\}/.exec(readFileSync(file, 'utf8'))?.[1] ?? '';
  assert.match(small('src/styles/touch.css'), /\.callouts \{[^}]*right: var\(--side\);[^}]*justify-items: end/);
  assert.match(small('src/styles/ways.css'), /\.callouts > \.toast \{ justify-items: end; \}/);
  assert.match(small('src/styles/ways.css'), /\.way-hints \{[^}]*right: 0;[^}]*justify-items: end/);
});

test('pausing clears whatever was still on screen', () => {
  withFakeDom(() => {
    const callouts = createCallouts(false), root = fake(callouts.element);
    callouts.write({ driftPoints: 40, driftMultiplier: 2, driftActive: true, wrongWay: true }, true);
    callouts.clear();
    assert.equal(root.byClass('drift')[0]?.classList.contains('on'), false);
    assert.equal(root.byClass('wrong-way')[0]?.classList.contains('on'), false);
  });
});

test('wrong way takes the place of the drift callout', () => {
  withFakeDom(() => {
    const callouts = createCallouts(false), root = fake(callouts.element);
    callouts.write({ driftPoints: 40, driftMultiplier: 2, driftActive: true, wrongWay: true }, true);
    assert.equal(root.byClass('drift')[0]?.classes.has('on'), false);
    assert.equal(root.byClass('wrong-way')[0]?.classes.has('on'), true);
  });
});

test('the call of the last lap has its own words beside the countdown and goes with everything else', () => {
  withFakeDom(() => {
    const callouts = createCallouts(false), said = fake(callouts.announceElement), counted = fake(callouts.countdownElement);
    callouts.announce('Final lap');
    assert.equal(said.children.at(-1)?.textContent, 'Final lap');
    assert.equal(counted.textContent, '');
    callouts.countdown('2nd', 6);
    assert.ok(counted.classes.has('on'));
    callouts.clear();
    assert.deepEqual([said, counted].map((element) => element.children.at(-1)?.textContent), ['', '']);
    assert.ok(!counted.classes.has('on'));
  });
});
