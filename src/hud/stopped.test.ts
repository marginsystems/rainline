import assert from 'node:assert/strict';
import { test } from 'node:test';
import { make } from './dom.ts';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { NoGraphicsError } from '../render/graphics-recovery.ts';
import { showStopped, STOPPED, whyStopped } from './stopped.ts';

test('a game that cannot go on says so, once, and offers the way back', () => {
  withFakeDom(() => {
    const root = make('div', 'hud'), frames: (() => void)[] = [];
    let restarts = 0;
    showStopped(root, 'loading', () => { restarts++; }, (show) => { frames.push(show); });
    showStopped(root, 'graphics', () => undefined, (show) => { frames.push(show); });
    const sheets = fake(root).byClass('stopped');
    assert.deepEqual([sheets.length, frames.length, root.dataset['stopped'], sheets[0]?.getAttribute('aria-label')], [1, 1, 'soon', STOPPED.loading.title]);
    frames[0]?.();
    assert.equal(root.dataset['stopped'], 'on');
    sheets[0]?.byClass('primary')[0]?.fire('click');
    assert.equal(restarts, 1);
  });
});

test('the words name what is really wrong: a missing file, a browser without 3D or one that pauses it after a crash', () => {
  assert.equal(whyStopped(new Error('Missing road.bin'), false), 'loading');
  assert.equal(whyStopped(new Error('Missing road.bin'), true), 'loading');
  assert.equal(whyStopped(new NoGraphicsError('none'), false), 'missing');
  assert.equal(whyStopped(new NoGraphicsError('blocked'), true), 'paused');
});
