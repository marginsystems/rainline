import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pursuitIntensity } from './pursuit-audio.ts';

test('pursuit intensity is silent at zero heat and swells as chasing cruisers close in', () => {
  assert.equal(pursuitIntensity(0, 5, 10, false), 0);
  const far = pursuitIntensity(3, 5, 260, false);
  const mid = pursuitIntensity(3, 5, 120, false);
  const close = pursuitIntensity(3, 5, 18, false);
  assert.ok(far > 0 && far < mid && mid < close, `expected ${far} < ${mid} < ${close}`);
  assert.ok(close > 0.7 && close <= 1);
});

test('pursuit intensity rises with wanted level and drops cleanly while evading', () => {
  const lowHeat = pursuitIntensity(1, 5, 20, false);
  const maxHeat = pursuitIntensity(5, 5, 20, false);
  assert.ok(maxHeat > lowHeat + 0.3, `expected ${maxHeat} > ${lowHeat}`);
  assert.equal(maxHeat, 1);

  const chasing = pursuitIntensity(4, 5, 80, false);
  const evading = pursuitIntensity(4, 5, 80, true);
  assert.ok(evading < chasing * 0.6, `expected evading ${evading} < chasing ${chasing}`);

  const noChaser = pursuitIntensity(2, 5, Number.POSITIVE_INFINITY, false);
  assert.ok(noChaser > 0 && noChaser < 0.25, `unexpected distant echo ${noChaser}`);
});
