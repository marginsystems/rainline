import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FACADE } from './facade.ts';
import { glassShare, lampLevel, meanLevel, STYLE_NAMES, STYLES } from './facade-styles.ts';

test('rooms differ in brightness by far more than two times, and only a few are strong', () => {
  for (const levels of [FACADE.office, FACADE.home]) {
    const [dim, middle, strong] = [lampLevel(levels, 0.2), lampLevel(levels, 0.5), lampLevel(levels, 0.95)];
    assert.ok(strong / dim > 7, `${(strong / dim).toFixed(1)} times`);
    assert.ok(middle < strong / 4, 'most rooms stay quiet');
  }
});

test('the mean brightness of the rooms is the one a melted tower takes', () => {
  for (const levels of [FACADE.office, FACADE.home]) {
    let sum = 0;
    for (let i = 0; i < 5000; i++) sum += lampLevel(levels, (i + 0.5) / 5000);
    assert.ok(Math.abs(sum / 5000 - meanLevel(levels)) < 0.002);
  }
});

test('a curtain wall is nearly all glass and a stone house mostly wall', () => {
  assert.ok(glassShare(STYLES.curtain) > 0.75 && glassShare(STYLES.stone) < 0.3);
  for (const name of STYLE_NAMES) assert.ok(glassShare(STYLES[name]) > 0 && glassShare(STYLES[name]) < 1, name);
});
