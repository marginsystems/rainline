import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { PORTAL_BUILDS } from '../portal/builds.ts';
import { createMakerCredit, MAKER, makerLink } from './maker-credit.ts';

const WORDS = 'Built by Mergestorm';

test('a page of its own opens the maker in a new tab and gives the keyboard back to the game', () => {
  withFakeDom(() => {
    const credit = fake(createMakerCredit(makerLink({}, 'production')));
    assert.deepEqual([credit.tag, credit.textContent, ...['id', 'href', 'target', 'rel'].map((name) => credit.getAttribute(name))], ['a', WORDS, 'maker', MAKER.href, '_blank', 'noopener']);
    credit.focus();
    assert.equal(credit.fire('click').prevented, false);
    assert.equal(credit.focused, false);
  });
});

test('on the arcade, whose frame opens no tabs, the arcade opens the link', () => {
  withFakeDom(() => {
    const opened: string[] = [];
    const credit = fake(createMakerCredit(makerLink({ OWA: { open: (url: string) => { opened.push(url); } } }, 'production')));
    assert.equal(credit.getAttribute('href'), MAKER.href);
    assert.equal(credit.fire('click').prevented, true);
    assert.deepEqual(opened, [MAKER.href]);
  });
});

test('when the arcade refuses the address, the browser follows the link itself', () => {
  withFakeDom(() => {
    const credit = fake(createMakerCredit(makerLink({ OWA: { open: () => false } }, 'production')));
    assert.equal(credit.fire('click').prevented, false);
  });
});

test('builds for other portals and an arcade that opens no links show plain text', () => {
  withFakeDom(() => {
    const portals = Object.values(PORTAL_BUILDS).map(({ mode }) => makerLink({ OWA: { open: () => undefined } }, mode));
    for (const link of [...portals, makerLink({ OWA: {} }, 'production')]) {
      const credit = fake(createMakerCredit(link));
      assert.deepEqual([credit.tag, credit.textContent, credit.getAttribute('href')], ['span', WORDS, null]);
    }
  });
});

test('in a frame a press on the credit is not the first press that wakes the sound', () => {
  withFakeDom(() => {
    const kept = [{}, window].map((parent) => {
      Object.assign(window, { parent });
      const credit = fake(createMakerCredit({ kind: 'tab' }));
      return [credit.fire('pointerdown'), credit.fire('keydown', 'Enter'), credit.fire('keydown', 't')].map(({ stopped }) => stopped);
    });
    assert.deepEqual(kept, [[true, true, false], [false, false, false]]);
  });
});
