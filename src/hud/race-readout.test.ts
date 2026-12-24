import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { bestDriftText, bestText, clockText, createLapReadout, createScoreReadout, lapCount, lapNow, scoreMatters } from './race-readout.ts';

test('the clock drops the empty tens of minutes', () => {
  assert.equal(clockText(41.21), '0:41.210');
  assert.equal(clockText(83.456), '1:23.456');
  assert.equal(clockText(754), '12:34.000');
});

test('the best lap shows only once there is one, with the gap when the last lap was slower', () => {
  assert.equal(bestText({ lastLap: null, bestLap: null }), '');
  assert.equal(bestText({ lastLap: 41.21, bestLap: 41.21 }), 'Best 0:41.210');
  assert.equal(bestText({ lastLap: 42.5, bestLap: 41.21 }), 'Best 0:41.210  +1.290');
});

test('the score waits for the first drift', () => {
  assert.equal(scoreMatters({ total: 0, bestDrift: 0, driftActive: false }), false);
  assert.equal(scoreMatters({ total: 0, bestDrift: 0, driftActive: true }), true);
  assert.equal(scoreMatters({ total: 900, bestDrift: 900, driftActive: false }), true);
  assert.equal(bestDriftText('Best drift', 0), '');
  assert.equal(bestDriftText('Best drift', 1240), 'Best drift 1,240');
});

test('both corners write what they are given', () => {
  withFakeDom(() => {
    const lap = createLapReadout(), score = createScoreReadout('Best drift');
    lap.write({ lap: 0, lapSeconds: 5.5, lastLap: null, bestLap: null });
    assert.equal(fake(lap.element).byClass('readout-value')[0]?.textContent, '0:05.500');
    const view = { total: 500, bestDrift: 500, driftActive: false };
    for (let i = 0; i < 200; i++) score.roll(view, 1 / 60);
    score.write(view);
    assert.equal(fake(score.total).textContent, '500');
    assert.equal(fake(score.element).classes.has('on'), true);
  });
});

test('the place shows only while there are rivals to be placed against', () => {
  withFakeDom(() => {
    const lap = createLapReadout(), view = { lap: 1, lapSeconds: 5.5, lastLap: null, bestLap: null }, place = fake(lap.element).byClass('place')[0];
    lap.write(view);
    assert.equal(place?.classes.has('on'), false);
    lap.write({ ...view, place: { now: 3, field: 4 } });
    assert.equal(place?.classes.has('on'), true);
    assert.match(place?.textContent ?? '', /3/);
    assert.match(place?.textContent ?? '', /\/4/);
    lap.write({ ...view, place: null });
    assert.equal(place?.classes.has('on'), false);
  });
});

test('a race counts its laps and never past the last one', () => {
  assert.equal(`${lapNow({ lap: 0, laps: 3 })}${lapCount({ laps: 3 })}`, '1/3');
  assert.equal(`${lapNow({ lap: 4, laps: 3 })}${lapCount({ laps: 3 })}`, '3/3');
  assert.equal(`${lapNow({ lap: 12, laps: null })}${lapCount({ laps: null })}`, '12');
  withFakeDom(() => {
    const lap = createLapReadout(), view = { lap: 2, laps: 3, lapSeconds: 5.5, lastLap: null, bestLap: null }, said = (name: string): string | undefined => fake(lap.element).byClass(name)[0]?.children.at(-1)?.textContent;
    lap.write(view);
    assert.deepEqual([said('lap-number'), said('lap-count')], ['2', '/3']);
    lap.write({ ...view, laps: null });
    assert.deepEqual([said('lap-number'), said('lap-count')], ['2', '']);
  });
});
