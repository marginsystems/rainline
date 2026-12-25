import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSE_RELIEF, STATION } from '../../sim/mirage/course.ts';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createJumpGuide, JUMP_GUIDE, metresToJump } from './jump-guide.ts';

test('only the approach up to the lip shows the jump, including the retry', () => {
  assert.equal(metresToJump(null), null);
  assert.equal(metresToJump(STATION.rampTo - JUMP_GUIDE.approach - 1), null);
  assert.equal(metresToJump(STATION.rampTo - JUMP_GUIDE.approach), JUMP_GUIDE.approach);
  assert.equal(metresToJump(STATION.rampTo - 1), 1);
  assert.equal(metresToJump(STATION.rampTo), null);
  assert.equal(metresToJump(STATION.spanFrom), null);
  for (const rescue of COURSE_RELIEF.rescues) assert.equal(metresToJump(rescue.station), STATION.rampTo - rescue.station);
});

test('the target and range follow the dial units, and losing speed withdraws clearance', () => {
  withFakeDom(() => {
    const guide = createJumpGuide(), element = fake(guide.element), dt = 1 / 30;
    guide.update(STATION.rampTo - 100, 150, 'mph', dt);
    assert.ok(element.classes.has('on'));
    assert.equal(element.classes.has('ready'), false);
    assert.match(element.textContent, /Jump in 328 ft110\+ mph/);
    guide.update(STATION.rampTo - 80, 178, 'mph', dt);
    assert.ok(element.classes.has('ready'));
    guide.update(STATION.rampTo - 60, 178, 'kmh', dt);
    assert.equal(element.classes.has('ready'), false);
    assert.match(element.textContent, /Jump in 60 m/);
    assert.match(element.textContent, /180\+ km\/h/);
    guide.update(STATION.rampTo - 30, 180, 'kmh', dt);
    assert.ok(element.classes.has('ready'));
    guide.update(STATION.rampTo - 20, 165, 'kmh', dt);
    assert.equal(element.classes.has('ready'), false);
    guide.update(null, 200, 'kmh', dt);
    assert.equal(element.classes.has('on'), false);
  });
});
