import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDLE_INPUT } from '../sim/car.ts';
import { createDriftScore, type DriftScore } from '../sim/drift-score.ts';
import type { Standing } from '../sim/mirage/race-end.ts';
import { createRace, stepRace, type Race } from '../sim/race.ts';
import type { ResultsChoice, ResultsView } from './hud/results-panel.ts';
import type { MenuPad } from './input.ts';
import { createRaceFinish, driftCounted, FINISH, type RaceFinish } from './race-finish.ts';
import type { RoadRace } from './world/road-race.ts';

const DT = 1 / 60, LAP = 300, SPEED = 50;

interface Bench {
  readonly finish: RaceFinish;
  readonly told: string[];
  readonly pressed: Set<string>;
  readonly pad: { now: MenuPad };
  readonly field: { seat: number; distance: number; speed: number; returns: number }[];
  readonly shown: ResultsView[];
  readonly orders: (readonly Standing[])[];
  readonly race: Race;
  readonly drift: DriftScore;
  pick(choice: ResultsChoice): void;
  run(seconds: number, speed?: number): void;
  wait(seconds: number): void;
}

function bench(laps: number | null = 2, rivalSpeeds: readonly number[] = [52, 40, 30], start = -14): Bench {
  const told: string[] = [], pressed = new Set<string>(), pad: Bench['pad'] = { now: { across: 0, press: false } }, shown: ResultsView[] = [], orders: (readonly Standing[])[] = [];
  const field = rivalSpeeds.map((speed, seat) => ({ seat, distance: start - 7 * (seat + 1), speed, returns: 0 })), race = createRace(), drift = createDriftScore(), car = { distance: start, speed: SPEED };
  const handlers: ((choice: ResultsChoice) => void)[] = [];
  const road = { laps, field, racers: [], finish: () => { told.push('road closed'); } } as unknown as RoadRace;
  const finish = createRaceFinish({
    setMode: (mode) => { told.push(`mode ${mode}`); },
    countdown: (text) => { told.push(`call ${text}`); },
    announce: (text) => { told.push(`say ${text}`); },
    results: {
      element: undefined as unknown as HTMLElement,
      show: (view) => { shown.push(view); },
      order: (standings) => { orders.push(standings); },
      arm: (on) => { told.push(`armed ${on}`); },
      move: (step) => { told.push(`move ${step}`); },
      press: () => { told.push('press'); },
      onPick: (handler) => { handlers.push(handler); },
    },
  }, {
    read: () => { if (pressed.has('pad start')) { pressed.delete('pad start'); pressed.add('Enter'); } return IDLE_INPUT; },
    menu: () => pad.now,
    consume: (code) => pressed.delete(code),
  }, road, {
    play: (sound) => { told.push(`sound ${sound}`); },
    click: () => { told.push('click'); },
    crossed: () => { told.push('crossed'); return () => IDLE_INPUT; },
    fade: () => Promise.resolve(),
    leave: (restart) => { told.push(restart ? 'again' : 'lobby'); },
  });
  const step = (speed: number): void => {
    car.distance += speed * DT;
    car.speed = speed;
    for (const rival of field) rival.distance += rival.speed * DT;
    stepRace(race, car.distance, LAP, DT);
    finish.step({ car, race, drift, lapMetres: LAP }, DT);
  };
  return {
    finish, told, pressed, pad, field, shown, orders, race, drift,
    pick: (choice) => { for (const handler of handlers) handler(choice); },
    run(seconds, speed = SPEED) { for (let i = 0; i < Math.round(seconds / DT); i++) { finish.frame(DT); step(speed); } },
    wait(seconds) { for (let i = 0; i < Math.round(seconds / DT); i++) finish.frame(DT); },
  };
}

const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

test('the last lap is called once at its start, and the last line ends the race with the place', () => {
  const { finish, told, run, shown } = bench();
  run(6);
  assert.deepEqual([told, finish.over, finish.laps], [[], false, 2]);
  run(1);
  assert.deepEqual(told, ['say Final lap', 'sound countdown-go']);
  told.length = 0;
  run(5.4);
  assert.deepEqual(told, ['mode finished', 'call 2nd', 'sound lap-complete', 'road closed', 'crossed']);
  assert.ok(finish.over && finish.driver);
  assert.deepEqual([shown[0]?.place, shown[0]?.standings.map(({ seat }) => seat)], [2, [0, -1, 1, 2]]);
  assert.ok(Math.abs((shown[0]?.seconds ?? 0) - 614 / SPEED) < 0.01, `${shown[0]?.seconds}`);
});

test('a win has the better sound, and a single lap has no last lap to call', () => {
  const { told, run } = bench(1, [30, 30, 30]);
  run(7);
  assert.deepEqual(told.slice(0, 3), ['mode finished', 'call 1st', 'sound best-lap']);
});

test('without rivals or without a number of laps the race goes on for ever', () => {
  const { finish, told, run } = bench(null);
  run(60);
  assert.deepEqual([finish.over, finish.view, finish.laps, told], [false, null, null, []]);
});

test('the display keeps the times of the line while the car drives on', () => {
  const { finish, run, race, drift } = bench(1);
  Object.assign(drift, { best: 200, active: true, current: 350.4 });
  run(6.4);
  const view = finish.view;
  assert.deepEqual([view?.lap, view?.laps, view?.bestDrift, view?.place], [1, 1, 350, { now: 2, field: 4 }]);
  assert.equal(view?.lapSeconds, race.lastLap);
  run(20);
  assert.equal(finish.view, view);
  assert.ok(race.lap > 3);
});

test('a drift that is still running at the line counts, a lost one does not', () => {
  assert.equal(driftCounted({ ...createDriftScore(), best: 900, active: true, current: 1200.6 }), 1201);
  assert.equal(driftCounted({ ...createDriftScore(), best: 900, active: false, current: 1200.6 }), 900);
});

test('the results follow the call after a moment and take no press before they are armed', () => {
  const { told, run, wait, pressed, finish } = bench(1);
  run(6.4);
  told.length = 0;
  const left = 6.4 - 314 / SPEED;
  wait(FINISH.resultsAfter - left - 0.1);
  assert.deepEqual(told, []);
  wait(0.2);
  assert.deepEqual(told, ['mode results']);
  pressed.add('Enter');
  wait(0.1);
  wait(FINISH.armAfter);
  assert.deepEqual(told, ['mode results', 'armed true']);
  assert.ok(finish.over);
});

test('Enter races again, Escape goes to the lobby, and only the first press counts', async () => {
  for (const [key, way] of [['Enter', 'again'], ['pad start', 'again'], ['Escape', 'lobby']] as const) {
    const { told, run, wait, pressed, pick } = bench(1);
    run(6.4);
    wait(FINISH.resultsAfter + FINISH.armAfter + 0.1);
    told.length = 0;
    pressed.add(key);
    wait(0.1);
    pick('lobby');
    await settled();
    assert.deepEqual(told, ['click', 'mode leaving', way], key);
  }
});

test('a pad button that is still down from driving does nothing until it is let go and pressed again', () => {
  const { told, run, wait, pad } = bench(1);
  pad.now = { across: 1, press: true };
  run(6.4);
  wait(FINISH.resultsAfter + FINISH.armAfter + 0.5);
  told.length = 0;
  wait(1);
  assert.deepEqual(told, []);
  pad.now = { across: 0, press: false };
  wait(0.1);
  pad.now = { across: -1, press: false };
  wait(0.5);
  pad.now = { across: 0, press: true };
  wait(0.5);
  assert.deepEqual(told, ['move -1', 'press']);
});

test('a rival that comes home while the results are open settles the order at once', () => {
  const { run, orders, field } = bench(1, [52, 49, 30]);
  run(9.5);
  const first = orders.at(-1)?.find(({ seat }) => seat === 2);
  assert.equal(first?.crossed, false);
  const before = orders.length;
  const last = field[2];
  if (last) last.distance = LAP + 1;
  run(DT * 2);
  assert.ok(orders.length > before);
  assert.equal(orders.at(-1)?.find(({ seat }) => seat === 2)?.crossed, true);
});

test('after a restart nothing of the last race is left', () => {
  const { finish, told, run } = bench(1);
  run(6.4);
  finish.reset();
  assert.deepEqual([finish.over, finish.view, finish.driver], [false, null, null]);
  told.length = 0;
  finish.frame(5);
  assert.deepEqual(told, []);
});
