import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { clearSkyShare, gradeDaylight, loadClearPhoto, loadDayPhoto, loadNightPhoto, PHOTO_DAY, photoEnvironmentRotation, photoTurn } from './night-sky.ts';

test('every night sky shares one load of the night photo', () => {
  assert.equal(loadNightPhoto(), loadNightPhoto());
});

test('every town sky shares one load of the day sky photo', () => {
  assert.equal(loadDayPhoto(), loadDayPhoto());
});

test('every town sky shares one load of the clear sky photo, apart from the overcast one', () => {
  assert.equal(loadClearPhoto(), loadClearPhoto());
  assert.notEqual(loadClearPhoto(), loadDayPhoto());
});

test('low clouds show the clear photo and heavy clouds the overcast one', () => {
  assert.equal(clearSkyShare(0.13), 1);
  assert.equal(clearSkyShare(PHOTO_DAY.clearClouds[0]), 1);
  assert.equal(clearSkyShare(PHOTO_DAY.clearClouds[1]), 0);
  assert.equal(clearSkyShare(0.9), 0);
  const middle = clearSkyShare((PHOTO_DAY.clearClouds[0] + PHOTO_DAY.clearClouds[1]) / 2);
  assert.ok(Math.abs(middle - 0.5) < 1e-9);
});

test('the photo turns so its sun sits where the game sun lights the street', () => {
  for (const angle of [0.4, 1.2, Math.PI / 2, 2.2, 2.9]) {
    const sun = new THREE.Vector3(-Math.cos(angle), Math.sin(angle) * 0.82, -0.37).normalize();
    const seen = sun.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(-photoTurn(sun)));
    const offset = Math.atan2(seen.z, seen.x) - PHOTO_DAY.clearSunAzimuth;
    assert.ok(Math.abs(Math.atan2(Math.sin(offset), Math.cos(offset))) < 1e-9);
    assert.ok(Math.abs(seen.y - sun.y) < 1e-9);
  }
});

test('the day grade stays off at sunset and fully on once the sun clears the horizon band', () => {
  assert.equal(gradeDaylight(0.25, 0), 0);
  assert.equal(gradeDaylight(0.8, 0.2), 0.8);
  assert.equal(gradeDaylight(1, 0.5), 1);
  assert.equal(gradeDaylight(0.6, -0.1), 0);
});

test('the lit environment turns the photo the same way as the sky dome', () => {
  for (const turn of [-2.4, -0.7, 0.3, 1.9]) {
    const lit = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(photoEnvironmentRotation(turn))).transpose();
    const dome = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationY(-turn));
    lit.elements.forEach((value, i) => assert.ok(Math.abs(value - (dome.elements[i] ?? Number.NaN)) < 1e-12));
  }
});
