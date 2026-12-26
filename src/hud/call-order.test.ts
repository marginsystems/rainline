import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRandom } from '../world/random.ts';
import { CALL_ORDER, createCallOrder, type Caller } from './call-order.ts';

const FRAME = 1 / 60, { craft, race } = CALL_ORDER.holds;

function board() {
  const shown: { readonly text: string; readonly at: number }[] = [];
  let now = 0;
  const order = createCallOrder(({ text }) => shown.push({ text, at: now }));
  return {
    shown, clear: order.clear,
    texts: (): string[] => shown.map(({ text }) => text),
    say: (caller: Caller, text: string): void => order.offer(caller, { text, tone: 'good' }),
    pass(seconds: number): void {
      const until = now + seconds - FRAME / 2;
      while (now < until) {
        now += FRAME;
        order.step(FRAME);
      }
    },
  };
}

test('a call of the craft stays up, and the call of the race follows it', () => {
  const calls = board();
  calls.say('craft', 'Wings out');
  calls.pass(0.1);
  calls.say('race', 'Overtake');
  calls.pass(craft - 0.15);
  assert.deepEqual(calls.texts(), ['Wings out']);
  calls.pass(0.1);
  assert.deepEqual(calls.texts(), ['Wings out', 'Overtake']);
});

test('a call of the race that has just come up is not cut off by the craft', () => {
  const calls = board();
  calls.say('race', 'Overtake');
  calls.pass(0.1);
  calls.say('craft', 'Splashdown');
  assert.deepEqual(calls.texts(), ['Overtake']);
  calls.pass(race);
  assert.deepEqual(calls.texts(), ['Overtake', 'Splashdown']);
  calls.pass(3);
  calls.say('race', 'Hit');
  calls.pass(race);
  calls.say('craft', 'Wheels down');
  assert.equal(calls.texts().at(-1), 'Wheels down');
});

test('calls of the race still replace each other at once, but never hold off the craft', () => {
  const calls = board();
  calls.say('race', 'Up to 3rd');
  calls.say('race', 'Up to 2nd');
  assert.deepEqual(calls.texts(), ['Up to 3rd', 'Up to 2nd']);
  calls.say('craft', 'Wings out');
  for (let i = 0; i < 8; i++) {
    calls.say('race', `Near miss ${i}`);
    calls.pass(0.1);
  }
  assert.deepEqual(calls.texts(), ['Up to 3rd', 'Up to 2nd', 'Wings out']);
  calls.pass(craft);
  assert.equal(calls.texts().at(-1), 'Near miss 7');
});

test('a call that had to wait too long is dropped, and a cleared board forgets all', () => {
  const calls = board();
  calls.say('craft', 'Barrel roll');
  calls.say('race', 'Slipstream');
  calls.pass(0.6);
  calls.say('craft', 'Over the bridge');
  calls.pass(5);
  assert.deepEqual(calls.texts(), ['Barrel roll', 'Over the bridge']);
  calls.say('craft', 'Splashdown');
  calls.say('race', 'Overtake');
  calls.clear();
  calls.pass(5);
  assert.equal(calls.texts().at(-1), 'Splashdown');
  calls.say('craft', 'Wheels down');
  calls.clear();
  calls.say('craft', 'Wings out');
  assert.equal(calls.texts().at(-1), 'Wings out');
});

test('whatever comes in whichever order, no call flickers past', () => {
  const calls = board(), random = seededRandom(11), seen = { craft: 0, race: 0 };
  for (let i = 0; i < 6000; i++) {
    const caller: Caller = random() < 0.4 ? 'craft' : 'race';
    if (random() < 0.04) calls.say(caller, `${caller} ${i}`);
    calls.pass(FRAME);
  }
  for (const [i, next] of calls.shown.entries()) {
    const before = calls.shown[i - 1], stayed = next.at - (before?.at ?? Number.NEGATIVE_INFINITY) + FRAME / 2;
    if (before?.text.startsWith('craft')) assert.ok(stayed >= craft, `${before.text} stayed ${stayed}, then ${next.text}`);
    else if (next.text.startsWith('craft')) assert.ok(stayed >= race, `${before?.text} stayed ${stayed}, then ${next.text}`);
    seen[next.text.startsWith('craft') ? 'craft' : 'race']++;
  }
  assert.ok(seen.craft > 30 && seen.race > 30, JSON.stringify(seen));
});
