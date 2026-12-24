import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFrameLoop, FRAME_LOOP } from './frame-loop.ts';

test('placing the world takes no time and asks for no frame, and the first frame counts from the start of the loop', () => {
  const steps: number[] = [], frames: ((now: number) => void)[] = [];
  const loop = createFrameLoop((ms) => { steps.push(ms); }, undefined, { now: () => 5000, next: (frame) => { frames.push(frame); } });
  loop.place();
  loop.place();
  assert.deepEqual([steps, frames.length], [[FRAME_LOOP.placingMs, FRAME_LOOP.placingMs], 0]);
  loop.start();
  frames[0]?.(5016);
  frames[1]?.(5033);
  assert.deepEqual([steps.slice(2), frames.length], [[16, 17], 3]);
});

function failing(broken: readonly boolean[]) {
  const frames: ((now: number) => void)[] = [];
  let at = 0, stops = 0;
  createFrameLoop(() => { if (broken[at++]) throw new Error('one bad frame'); }, () => { stops++; }, { now: () => 0, next: (frame) => { frames.push(frame); } }).start();
  for (let i = 0; i < broken.length; i++) frames[i]?.(i * 16);
  return { stops, frames: frames.length };
}

test('one bad frame does not freeze the game', (context) => {
  context.mock.method(console, 'error', () => undefined);
  assert.deepEqual(failing([false, true, true, false, true, false]), { stops: 0, frames: 7 });
});

test('a game that cannot draw any more says so once instead of standing still', (context) => {
  context.mock.method(console, 'error', () => undefined);
  assert.deepEqual(failing([false, true, true, true, true]), { stops: 1, frames: 1 + FRAME_LOOP.failuresInARow });
});
