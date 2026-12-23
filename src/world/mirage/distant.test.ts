import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BRIDGE } from './bridge-plan.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { DISTANT, settles } from './distant.ts';

test('the bridge is shaded around the car and leaves no lines on the hills in front of it by day', () => {
  const near = new THREE.Group(), far = new THREE.Group(), bridge = new THREE.Group(), settle = settles(bridge, near, far, DISTANT.bridge);
  near.add(bridge);
  for (const station of [...BRIDGE.towers, STATION.tunnelTo, 1000]) {
    settle(station);
    assert.equal(bridge.parent, near, String(station));
  }
  for (const station of [0, 200, STATION.tunnelFrom, 1900, 2590]) {
    settle(station);
    settle(station);
    assert.equal(bridge.parent, far, String(station));
    assert.equal(near.children.length + far.children.length, 1);
  }
});
