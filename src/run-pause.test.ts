import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameMode, PauseChoice } from './hud/hud.ts';
import { createRunPause, type RunPause } from './run-pause.ts';

interface Bench {
  readonly run: RunPause;
  readonly modes: GameMode[];
  readonly left: boolean[];
  readonly restored: () => number;
  press(...codes: string[]): void;
  pick(choice: Exclude<PauseChoice, 'settings'>): void;
  settings(open: boolean): void;
}

function bench(mode: GameMode): Bench {
  const modes: GameMode[] = [], left: boolean[] = [], pressed = new Set<string>();
  let restored = 0;
  let pick: Bench['pick'] = () => undefined, settingsOpen = false;
  const hud = {
    setMode: (next: GameMode) => { modes.push(next); },
    get settingsOpen() { return settingsOpen; },
    closeSettings: () => { const was = settingsOpen; settingsOpen = false; return was; },
    onPause: (handler: Bench['pick']) => { pick = handler; },
  };
  const controls = {
    read: () => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false }),
    consume: (code: string) => pressed.delete(code),
    discard: () => pressed.clear(),
  };
  const run = createRunPause(hud, controls, { mode: () => mode, restoreCountdown: () => { restored++; }, click: () => undefined, fade: () => Promise.resolve(), leave: (restart) => { left.push(restart); } });
  return { run, modes, left, restored: () => restored, press: (...codes) => { for (const code of codes) pressed.add(code); }, pick: (choice) => pick(choice), settings: (open) => { settingsOpen = open; } };
}

test('a run stops where it is and goes on in the mode it was in', () => {
  for (const mode of ['racing', 'countdown'] as const) {
    const { run, modes, press } = bench(mode);
    assert.equal(run.pause(), true);
    assert.equal(run.held, true);
    press('Escape');
    run.step(1 / 60);
    assert.equal(run.held, false);
    assert.deepEqual(modes, ['paused', mode]);
  }
});

test('there is nothing to pause in the lobby', () => {
  const { run, modes } = bench('lobby');
  assert.equal(run.pause(), false);
  assert.equal(run.held, false);
  assert.deepEqual(modes, []);
});

test('Escape closes settings first, and Enter does not resume behind them', () => {
  const { run, press, settings } = bench('racing');
  run.pause();
  settings(true);
  press('Enter');
  run.step(1 / 60);
  press('Escape');
  run.step(1 / 60);
  assert.equal(run.held, true);
  press('Escape');
  run.step(1 / 60);
  assert.equal(run.held, false);
});

test('leaving stays frozen until the picture has faded, and fires once', async () => {
  const { run, modes, left, pick } = bench('racing');
  run.pause();
  pick('restart');
  pick('lobby');
  pick('resume');
  assert.equal(run.held, true);
  await new Promise((done) => setImmediate(done));
  assert.equal(run.held, false);
  assert.deepEqual(modes, ['paused', 'leaving']);
  assert.deepEqual(left, [true]);
});

test('the camera only moves for a moment after a new view was picked', () => {
  const { run } = bench('racing');
  run.pause();
  assert.equal(run.step(0.5), 0);
  run.settleCamera();
  assert.deepEqual([run.step(0.7), run.step(0.7), run.step(0.7)], [0.7, 0.7, 0]);
});

test('pausing interrupts that frame and only a resumed countdown restores its digit', () => {
  for (const mode of ['countdown', 'racing'] as const) {
    const { run, press, pick, restored } = bench(mode);
    press('Enter');
    assert.equal(run.pause(), true);
    run.step(1 / 60);
    assert.equal(run.held, true);
    pick('resume');
    assert.equal(restored(), mode === 'countdown' ? 1 : 0);
    assert.equal(run.held, false);
  }
});
