import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crashedLately, NoGraphicsError, openGraphics, RECOVERY, recoverGraphics, whenGraphicsReturn } from './graphics-recovery.ts';

function player(storage = true) {
  const canvas = new EventTarget(), kept = new Map<string, string>(), opened = 1_000_000, later: (() => void)[] = [];
  let now = opened, loads = 0, stuck = 0;
  const page = {
    now: () => now, age: () => now - opened, read: (key: string) => kept.get(key) ?? null, reload: () => { loads++; },
    write: (key: string, value: string) => { if (storage) kept.set(key, value); return storage; },
    later: (run: () => void) => { later.push(run); },
  };
  recoverGraphics(canvas, () => { stuck++; }, page);
  const lose = (): boolean => {
    const lost = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lost);
    return lost.defaultPrevented;
  };
  return {
    page, lose, loads: () => loads, stuck: () => stuck, wait: (time: number) => { now += time; }, runOut: () => { for (const run of later.splice(0)) run(); },
    crash() {
      const caught = lose();
      canvas.dispatchEvent(new Event('webglcontextrestored'));
      return caught;
    },
  };
}

test('when the graphics come back after a crash the game starts afresh by itself', () => {
  const { crash, loads, runOut } = player();
  assert.equal(crash(), true, 'the browser is asked to bring the graphics back');
  runOut();
  assert.equal(loads(), 1);
});

test('graphics that never come back do not leave a dead picture on the screen', () => {
  const { lose, loads, runOut } = player();
  lose();
  assert.equal(loads(), 0);
  runOut();
  assert.equal(loads(), 1);
});

test('graphics that crash again and again never send the page round in circles, the player is asked instead', () => {
  const { crash, wait, loads, stuck } = player();
  crash();
  wait(RECOVERY.apart / 4);
  crash();
  assert.deepEqual([loads(), stuck()], [1, 1]);
  wait(RECOVERY.apart);
  crash();
  assert.deepEqual([loads(), stuck()], [2, 1]);
});

test('a page that may not store anything only starts afresh once it has run for a while', () => {
  const { crash, wait, loads, stuck } = player(false);
  crash();
  assert.deepEqual([loads(), stuck()], [0, 1], 'it might be the crash it has just reloaded for');
  wait(RECOVERY.apart);
  crash();
  assert.equal(loads(), 1);
});

test('a crash is remembered for a while, so that the next start can be easier on the graphics', () => {
  const { page, crash, wait } = player();
  assert.equal(crashedLately(page), false);
  crash();
  assert.equal(crashedLately(page), true);
  wait(RECOVERY.rememberedMs);
  assert.equal(crashedLately(page), false);
});

test('a browser that paused the graphics is asked again until it gives them back, then the game starts once', () => {
  const asked: number[] = [], answers = [false, false, true], later: (() => void)[] = [];
  let starts = 0;
  whenGraphicsReturn(() => { starts++; }, () => answers.shift() ?? true, (run, ms) => { asked.push(ms); later.push(run); });
  for (let i = 0; i < 5; i++) later.shift()?.();
  assert.deepEqual([asked, starts], [[RECOVERY.askMs, RECOVERY.askMs, RECOVERY.askMs], 1]);
});

test('a page without graphics says exactly that', () => {
  assert.equal(openGraphics(() => 'card'), 'card');
  assert.throws(() => openGraphics(() => { throw new Error('Error creating WebGL context.'); }), NoGraphicsError);
});
