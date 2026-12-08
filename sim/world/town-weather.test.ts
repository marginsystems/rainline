import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faultyLamp, townWeather, TOWN_WEATHER } from './town-weather.ts';

test('Malibu starts before dusk and cycles through night, dawn and daylight', () => {
  const daylight = (hour: number): number => {
    const seconds = (hour - TOWN_WEATHER.startingHour) / 24 * TOWN_WEATHER.daySeconds;
    return townWeather(seconds).day;
  };
  assert.ok(townWeather(0).day > 0.7);
  assert.equal(daylight(1), 0);
  assert.ok(daylight(6) > 0 && daylight(6) < 1);
  assert.equal(daylight(12), 1);
  assert.ok(Math.abs(townWeather(0).day - townWeather(TOWN_WEATHER.daySeconds).day) < 1e-10);
});

test('clouds bring intermittent rain and a faulty light is steady between short dropouts', () => {
  const rain = Array.from({ length: 480 }, (_, i) => townWeather(i).rain);
  assert.ok(rain.includes(0) && rain.includes(1));
  const pulse = Array.from({ length: 130 }, (_, i) => faultyLamp(i * 0.01, 0));
  assert.ok(pulse.includes(TOWN_WEATHER.faultyLow));
  assert.ok(pulse.slice(60).every((strength) => strength === 1));
});

test('the first half-minute opens under broken cloud before rain can roll in', () => {
  for (let second = 0; second <= 30; second++) {
    const weather = townWeather(second);
    assert.equal(weather.rain, 0);
    assert.equal(weather.day, 1);
    assert.ok(weather.clouds < TOWN_WEATHER.rain[0]);
  }
  assert.ok(Array.from({ length: 100 }, (_, second) => townWeather(second + 30).rain).some((rain) => rain > 0));
});
