import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR } from '../../sim/car.ts';
import { createCraft, FLOAT } from '../../sim/mirage/craft.ts';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { UNITS } from '../units.ts';
import { craftRevs, craftShown, createSpeedCluster, damageText, dash, nitroStateOf, segmentFill, shownRevs, type ClusterView } from './speed-cluster.ts';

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

test('in the air and on the water the gauge follows the thrust, and hands over with the craft', () => {
  const craft = createCraft(), view = { ...VIEW, route: { craft } };
  assert.equal(shownRevs(VIEW), VIEW.rpm);
  assert.equal(shownRevs(view), VIEW.rpm);
  Object.assign(craft, { kind: 'plane', lead: 1, thrust: 0.7 });
  const cruise = shownRevs(view);
  craft.thrust = 1;
  assert.ok(shownRevs(view) > cruise && shownRevs(view) <= 1);
  craft.afloat = 1;
  assert.ok(craftRevs(craft, FLOAT.boost * 3.6) <= 1 && craftRevs(craft, FLOAT.speed * 3.6) > craftRevs({ thrust: 0.2, afloat: 1 }, 40));
  let last = shownRevs({ ...view, rpm: 0.9 });
  for (; craft.lead > 0; craft.lead = Math.max(0, craft.lead - 0.05)) {
    const now = shownRevs({ ...view, rpm: 0.9 });
    assert.ok(Math.abs(now - last) < 0.06);
    last = now;
  }
});

test('a sign for the plane and the boat stands in for the gear, and nothing burns red there', () => {
  withFakeDom(() => {
    const craft = createCraft(), cluster = createSpeedCluster(), element = fake(cluster.element), view = { ...VIEW, rpm: 0.99, route: { craft } };
    cluster.write(view);
    assert.equal(element.dataset['craft'], 'car');
    assert.equal(element.classes.has('redline'), true);
    Object.assign(craft, { kind: 'plane', lead: 0.2 });
    assert.equal(craftShown(view), 'car');
    craft.lead = 1;
    cluster.write({ ...view, gear: 5 });
    assert.equal(element.dataset['craft'], 'plane');
    assert.equal(element.classes.has('redline'), false);
    craft.kind = 'boat';
    cluster.write(view);
    assert.equal(element.dataset['craft'], 'boat');
    assert.equal(element.byClass('craft-icon').length, 2);
  });
});
