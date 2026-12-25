import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHASE } from './camera/chase-camera.ts';
import { COMING_ALIVE, createComingAlive } from './coming-alive.ts';
import { springSeconds, UI_SPRINGS } from './ui-spring.ts';

const FRAME = 1 / 60, degrees = (seconds: number): number => seconds * CHASE.orbitTurnsPerSecond * 360;

test('while the page still shows the picture of the opening view, the world behind it stands on that very moment', () => {
  const alive = createComingAlive(true);
  let world = 0;
  for (let at = 0; at < 20; at += 0.1) world += 0.1 * alive.pace(0.1, false, false);
  assert.ok(degrees(world) < 0.3, `the camera has turned ${degrees(world)} degrees behind the picture`);
});

test('the live scene fades in on top of the picture without a second car beside the first', () => {
  const alive = createComingAlive(true), fade = springSeconds(UI_SPRINGS.smooth);
  let world = 0;
  for (let at = 0; at < fade; at += FRAME) world += FRAME * alive.pace(FRAME, true, false);
  assert.ok(degrees(world) < 1, `the camera has turned ${degrees(world)} degrees when the picture is gone`);
});

test('the world gets going softly and then runs at its own pace', () => {
  const alive = createComingAlive(true);
  let last: number = COMING_ALIVE.still;
  for (let at = 0; at < COMING_ALIVE.seconds; at += FRAME) {
    const pace = alive.pace(FRAME, true, false);
    assert.ok(pace >= last && pace - last < 0.02, `${at} ${last} ${pace}`);
    last = pace;
  }
  assert.equal(alive.pace(FRAME, true, false), 1);
});

test('whoever presses Race at once does not wait, and films never do', () => {
  assert.equal(createComingAlive(true).pace(FRAME, true, true), 1);
  assert.equal(createComingAlive(false).pace(FRAME, false, false), 1);
});

test('a race started in the middle of the soft start wakes the world for good, also back in the lobby', () => {
  const alive = createComingAlive(true);
  alive.pace(COMING_ALIVE.seconds / 4, true, false);
  assert.equal(alive.pace(FRAME, true, true), 1);
  assert.equal(alive.pace(FRAME, true, false), 1);
});
