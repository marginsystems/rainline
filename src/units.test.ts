import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courseText, createUnitsSetting, DEFAULT_UNITS, distanceText, lengthText, parseUnits, speedDial, speedIn, speedUnit, UNIT_CHOICES, UNITS_STORAGE_KEY } from './units.ts';

test('miles per hour is the default, and only a known choice is read back', () => {
  assert.equal(DEFAULT_UNITS, 'mph');
  assert.equal(parseUnits(null), 'mph');
  assert.equal(parseUnits('knots'), 'mph');
  for (const choice of UNIT_CHOICES) assert.equal(parseUnits(choice), choice);
});

test('speed converts with its label', () => {
  assert.equal(Math.round(speedIn('mph', 160.9344)), 100);
  assert.equal(speedIn('kmh', 160), 160);
  assert.equal(speedUnit('mph'), 'mph');
  assert.equal(speedUnit('kmh'), 'km/h');
});

test('lengths and distances never mix the two systems', () => {
  assert.equal(lengthText('kmh', 62), '62 m');
  assert.equal(lengthText('mph', 62), '203 ft');
  assert.equal(distanceText('kmh', 443), '440 m');
  assert.equal(distanceText('mph', 243), '800 ft');
  assert.equal(distanceText('kmh', 1250), '1.3 km');
  assert.equal(distanceText('mph', 1609.344), '1.0 mi');
  assert.equal(courseText('mph', 3009), '1.9 mi');
  assert.equal(courseText('kmh', 3009), '3.0 km');
});

test('each dial reaches past the top speed and lands on whole marks', () => {
  for (const units of UNIT_CHOICES) {
    const dial = speedDial(units);
    assert.ok(dial.most > speedIn(units, 68 * 3.6), units);
    assert.equal(dial.most % dial.major, 0);
    assert.equal(dial.major % dial.minor, 0);
  }
});

test('a change is saved and told once', () => {
  const saved = new Map<string, string>(), told: string[] = [];
  const setting = createUnitsSetting((key) => saved.get(key) ?? null, (key, value) => { saved.set(key, value); });
  setting.onChange((units) => told.push(units));
  setting.set('kmh');
  setting.set('kmh');
  assert.equal(setting.current, 'kmh');
  assert.equal(saved.get(UNITS_STORAGE_KEY), 'kmh');
  assert.deepEqual(told, ['kmh']);
  assert.equal(createUnitsSetting((key) => saved.get(key) ?? null, () => undefined).current, 'kmh');
});
