import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOOT, finishBoot, isEmbeddedFrame, menuFirst, openMenu, openScene, sceneRevealer, type BootWindow, type ReadyPortal } from './boot-flow.ts';

test('the scene is shown one frame after the first render, and only once', () => {
  const host = { dataset: {} };
  const scheduled: (() => void)[] = [];
  const rendered = sceneRevealer(host, (show) => { scheduled.push(show); });
  assert.equal(Reflect.get(host.dataset, 'scene'), undefined);
  rendered();
  rendered();
  assert.equal(scheduled.length, 1);
  assert.equal(Reflect.get(host.dataset, 'scene'), undefined);
  for (const show of scheduled) show();
  assert.equal(Reflect.get(host.dataset, 'scene'), 'shown');
});

test('the menu is painted before the heavy work starts, and a hidden page does not wait for that', async () => {
  const calls: string[] = [], frames: (() => void)[] = [], never = (): Promise<void> => new Promise(() => undefined);
  const first = menuFirst({ showMenu: () => { calls.push('menu'); } }, (then) => { frames.push(then); }, never).then(() => { calls.push('painted'); });
  const settle = (): Promise<unknown> => new Promise((resolve) => setImmediate(resolve));
  frames.shift()?.();
  await settle();
  assert.deepEqual(calls, ['menu'], 'the frame that shows the menu still has to be drawn');
  frames.shift()?.();
  await first;
  assert.deepEqual(calls, ['menu', 'painted']);
  const waited: number[] = [];
  await menuFirst({ showMenu: () => undefined }, () => undefined, (ms) => { waited.push(ms); return Promise.resolve(); });
  assert.deepEqual(waited, [BOOT.paintMs]);
});

test('openMenu shows the menu at once and holds the world until the portal has delivered ready', async () => {
  const calls: string[] = [];
  let startPortal: (portal: ReadyPortal) => void = () => undefined;
  let deliver: () => void = () => undefined;
  const portal = new Promise<ReadyPortal>((resolve) => { startPortal = resolve; });
  let held = false;
  const opened = openMenu({ showMenu: () => { calls.push('menu'); } }, portal, () => new Promise(() => undefined)).then(() => { held = true; });
  assert.deepEqual(calls, ['menu']);
  startPortal({ ready: () => { calls.push('ready'); return new Promise<void>((resolve) => { deliver = resolve; }); } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ['menu', 'ready']);
  assert.equal(held, false);
  deliver();
  await opened;
  assert.equal(held, true);
});

test('openMenu stops holding the world after the hold time even if ready is never delivered', async () => {
  const waited: number[] = [];
  await openMenu({ showMenu: () => undefined }, new Promise<ReadyPortal>(() => undefined), (ms) => { waited.push(ms); return Promise.resolve(); });
  assert.deepEqual(waited, [BOOT.readyHoldMs]);
});

test('finishBoot keeps standalone windows on boot screen and skips straight to lobby with first-input unlock when framed', () => {
  const listeners = new Map<string, () => void>();
  const top: BootWindow & { parent?: unknown } = {
    parent: undefined,
    addEventListener(type, fn) { listeners.set(type, fn); },
  };
  top.parent = top;

  assert.equal(isEmbeddedFrame(top), false);
  let readyCalls = 0, lobbyCalls = 0, unlockCalls = 0;
  finishBoot(top, { setReady: () => { readyCalls++; } }, { unlock: () => { unlockCalls++; } }, () => { lobbyCalls++; }, false);
  assert.equal(readyCalls, 1);
  assert.equal(lobbyCalls, 0);
  assert.equal(listeners.size, 0);

  const framed: BootWindow = {
    parent: {},
    addEventListener(type, fn) { listeners.set(type, fn); },
  };
  assert.equal(isEmbeddedFrame(framed), true);
  finishBoot(framed, { setReady: () => { readyCalls++; } }, { unlock: () => { unlockCalls++; } }, () => { lobbyCalls++; }, false);
  assert.equal(readyCalls, 2);
  assert.equal(lobbyCalls, 1);
  assert.ok(listeners.has('pointerdown') && listeners.has('keydown'));
  listeners.get('pointerdown')?.();
  listeners.get('keydown')?.();
  assert.equal(unlockCalls, 1);
});

test('the game opens on whole pictures only: placed, prepared, placed again with the other cars, then drawn', async (context) => {
  const steps: string[] = [], step = (name: string) => (): Promise<void> => { steps.push(name); return Promise.resolve(); };
  await openScene({ place: () => { steps.push('place'); }, prepare: step('prepare'), arrived: step('cars'), passes: step('passes'), draw: step('draw') });
  assert.deepEqual(steps, ['place', 'prepare', 'cars', 'place', 'prepare', 'passes', 'draw']);
  const error = context.mock.method(console, 'error', () => undefined);
  steps.length = 0;
  await openScene({ place: () => undefined, prepare: step('prepare'), arrived: step('cars'), passes: () => Promise.reject(new Error('no picture')), draw: step('draw') });
  assert.equal(steps.at(-1), 'draw');
  assert.equal(error.mock.callCount(), 1);
});
