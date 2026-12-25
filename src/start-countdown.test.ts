import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStartCountdown, type StartCountdown } from './start-countdown.ts';

function setup(): { countdown: StartCountdown; events: string[] } {
  const events: string[] = [];
  const countdown = createStartCountdown((text) => events.push(text), () => events.push('beep'), () => events.push('go'));
  return { countdown, events };
}

test('the first digit follows the silent lead and GO starts the race once', () => {
  const { countdown, events } = setup();
  assert.equal(countdown.step(1), false);
  countdown.reset();
  assert.equal(countdown.step(0.25), false);
  countdown.restore();
  assert.deepEqual(events, []);
  assert.equal(countdown.step(0.1), false);
  assert.deepEqual(events, ['3', 'beep']);
  assert.equal(countdown.step(1), false);
  assert.equal(countdown.step(1), false);
  assert.equal(countdown.step(0.99), false);
  assert.deepEqual(events, ['3', 'beep', '2', 'beep', '1', 'beep']);
  assert.equal(countdown.step(0.02), true);
  countdown.restore();
  assert.equal(countdown.step(2), false);
  assert.deepEqual(events, ['3', 'beep', '2', 'beep', '1', 'beep', 'GO', 'go']);
});

test('resume restores each digit silently without changing its remaining time', () => {
  const { countdown, events } = setup();
  countdown.reset();
  countdown.step(0.85);
  for (const digit of ['3', '2', '1']) {
    countdown.restore();
    assert.deepEqual(events.splice(0), [digit, 'beep', digit]);
    assert.equal(countdown.step(0.25), false);
    assert.deepEqual(events, []);
    assert.equal(countdown.step(0.75), digit === '1');
  }
  assert.deepEqual(events, ['GO', 'go']);
});

test('a restart drops the paused number and a long frame skips missed beeps', () => {
  const { countdown, events } = setup();
  countdown.reset();
  countdown.step(2.5);
  countdown.reset();
  countdown.restore();
  countdown.step(0.35);
  assert.deepEqual(events, ['1', 'beep', '3', 'beep']);
  assert.equal(countdown.step(3), true);
  countdown.reset();
  assert.equal(countdown.step(4), true);
  assert.deepEqual(events.slice(-4), ['GO', 'go', 'GO', 'go']);
});
