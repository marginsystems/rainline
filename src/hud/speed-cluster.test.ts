import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR } from '../../sim/car.ts';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { UNITS } from '../units.ts';
import { createSpeedCluster, damageText, dash, nitroStateOf, segmentFill, type ClusterView } from './speed-cluster.ts';

const VIEW: ClusterView = { speedKmh: 160.9344, gear: 2, reversing: false, rpm: 0.5, boost: 1, boosting: false, damage: 0 };

test('nitro is firing, cooling, refilling or ready', () => {
  assert.equal(nitroStateOf(0.5, true, 0.4), 'firing');
  assert.equal(nitroStateOf(0.5, false, 0.4), 'cooling');
  assert.equal(nitroStateOf(CAR.boostMinToFire * 0.5, false, 0), 'refill');
  assert.equal(nitroStateOf(CAR.boostMinToFire, false, 0), 'ready');
});

test('the tach fills one segment after another and survives odd input', () => {
  assert.deepEqual([0, 1, 2, 3].map((i) => segmentFill(0.625, i, 4)), [1, 1, 0.5, 0]);
  assert.equal(segmentFill(3, 3, 4), 1);
  assert.equal(segmentFill(-1, 0, 4), 0);
  assert.equal(segmentFill(Number.NaN, 0, 4), 0);
  assert.equal(dash(0.5), '0.500 2');
});

test('damage stays off the screen until there is some', () => {
  assert.equal(damageText(0), '');
  assert.equal(damageText(0.34), 'Damage 34%');
});

test('the number is followed by its unit, and both change at once with the setting', () => {
  withFakeDom(() => {
    UNITS.set('mph');
    const cluster = createSpeedCluster(), element = fake(cluster.element);
    cluster.write(VIEW);
    const speed = element.byClass('speed')[0], unit = element.byClass('unit')[0];
    assert.equal(speed?.textContent, '100');
    assert.equal(unit?.textContent, 'mph');
    assert.equal(element.children.indexOf(unit ?? element), element.children.indexOf(speed ?? element) + 1);
    UNITS.set('kmh');
    assert.equal(speed?.textContent, '161');
    assert.match(unit?.textContent ?? '', /km\/h$/);
    UNITS.set('mph');
  });
});
