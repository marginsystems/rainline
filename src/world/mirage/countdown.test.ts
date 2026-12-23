import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COUNT, createCounter, hornStations, type Call } from './countdown.ts';

const DT = 1 / 60;

function drive(speedAt: (station: number) => number, from = 600): { readonly call: Call; readonly station: number; readonly seconds: number }[] {
  const counter = createCounter(), heard: { call: Call; station: number; seconds: number }[] = [];
  for (let station = from, seconds = 0; station < COUNT.until + 40 && seconds < 200; seconds += DT) {
    const speed = speedAt(station), call = counter.step({ lap: 1, station, speed, dt: DT });
    if (call !== null) heard.push({ call, station, seconds });
    station += speed * DT;
  }
  return heard;
}

test('at a steady pace the voice counts from ten to one and says lift-off at the end of the ramp', () => {
  const heard = drive(() => 45);
  assert.deepEqual(heard.map(({ call }) => call), ['start', 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 'lift']);
  const lift = heard.at(-1);
  assert.ok(lift && Math.abs(lift.station - COUNT.zero) < 2);
  for (const { call, seconds } of heard) if (typeof call === 'number') assert.ok(Math.abs((lift?.seconds ?? 0) - seconds - call) < 0.1, `${call} came at the wrong time`);
});

test('a boost skips numbers but never says one twice, too early or out of order', () => {
  const heard = drive((station) => (station > 1000 && station < 1200 ? 75 : 42)), numbers = heard.flatMap(({ call }) => (typeof call === 'number' ? [call] : []));
  assert.ok(numbers.length >= 7);
  numbers.forEach((value, i) => assert.ok(i === 0 || value < (numbers[i - 1] ?? 0)));
  assert.equal(heard.at(-1)?.call, 'lift');
});

test('words never run into each other and a standing car hears nothing', () => {
  const heard = drive(() => 90);
  heard.forEach(({ seconds }, i) => assert.ok(i === 0 || seconds - (heard[i - 1]?.seconds ?? 0) >= COUNT.gapSeconds - DT));
  const counter = createCounter();
  for (let i = 0; i < 600; i++) assert.equal(counter.step({ lap: 1, station: 720, speed: 0, dt: DT }), null);
});

test('every lap has its own count, and a start behind the ramp has none', () => {
  const counter = createCounter(), first = counter.step({ lap: 1, station: 1200, speed: 45, dt: 1 }), again = counter.step({ lap: 2, station: 1200, speed: 45, dt: 1 });
  assert.deepEqual([first, again], [5, 5]);
  assert.equal(createCounter().step({ lap: 1, station: 1430, speed: 45, dt: 1 }), null);
});

test('loudspeakers stand along the whole night street', () => {
  const stations = hornStations();
  assert.ok(stations.length > 8 && (stations[0] ?? 0) > COUNT.from && (stations.at(-1) ?? 0) < COUNT.zero);
});
