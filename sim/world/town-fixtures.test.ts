import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixtureOutput, lampProfile, TOWN_FIXTURES } from './town-fixtures.ts';
import { TOWN_WEATHER } from './town-weather.ts';

test('Malibu fixtures keep fixed ageing and colour traits, with varied brightness and occasional outages', () => {
  const group = Array.from({ length: 170 }, (_, id) => lampProfile(id));
  assert.deepEqual(group, Array.from({ length: 170 }, (_, id) => lampProfile(id)));
  assert.ok(new Set(group.map((profile) => profile.colour.join(','))).size >= 3);
  assert.ok(new Set(group.map((profile) => profile.brightness)).size >= 4);
  assert.ok(group.filter((profile) => profile.condition !== 'steady').length < group.length / 4);
  const dead = group.find((profile) => profile.condition === 'out');
  const faulty = group.find((profile) => profile.condition === 'flicker');
  assert.ok(dead && faulty);
  assert.equal(fixtureOutput(dead, 0), 0);
  assert.equal(fixtureOutput(dead, TOWN_WEATHER.faultyPeriod / 2), 0);
  const samples = Array.from({ length: 240 }, (_, index) => fixtureOutput(faulty, index * 0.1));
  assert.ok(samples.some((level) => level < faulty.brightness / 3));
  assert.ok(samples.filter((level) => level === faulty.brightness).length > samples.length * 0.85);
});

test('the underpass mixes working, intermittent, and failed fixtures', () => {
  const profiles = TOWN_FIXTURES.underpass.map(lampProfile);
  assert.deepEqual(profiles.map((profile) => profile.condition), ['steady', 'flicker', 'out']);
});
