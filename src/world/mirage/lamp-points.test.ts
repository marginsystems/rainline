import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildLampPoints, LAMP_POINTS, type LampSpot } from './lamp-points.ts';

const SPOTS: readonly LampSpot[] = [{ at: [1, 2, 3], colour: [2, 1, 0.5], metres: 4 }, { at: [-5, 20, 8], colour: [2, 0.1, 0.05], metres: 3, pulse: 0.5 }];

test('lamps stay off in daylight and come up from nothing at dusk', () => {
  const { points, update } = buildLampPoints(SPOTS), material = points.material;
  assert.ok(material instanceof THREE.ShaderMaterial);
  const night = material.uniforms.uNight;
  assert.ok(night);
  update(0, 0, 1080);
  assert.equal(points.visible, false);
  let before = 0;
  for (let share = LAMP_POINTS.from; share <= 1; share += 0.01) {
    update(share, 0, 1080);
    const now = Number(night.value);
    assert.ok(now >= before && now - before < 0.05, `${share.toFixed(2)}: ${before.toFixed(3)} to ${now.toFixed(3)}`);
    before = now;
  }
  update(1, 0, 1080);
  assert.equal(points.visible, true);
  assert.equal(night.value, 1);
});

test('a lamp moves with the part that carries it', () => {
  const { points, move } = buildLampPoints(SPOTS), places = points.geometry.getAttribute('position');
  move(1, new THREE.Vector3(7, 8, 9));
  assert.deepEqual([places.getX(1), places.getY(1), places.getZ(1)], [7, 8, 9]);
  assert.deepEqual([places.getX(0), places.getY(0), places.getZ(0)], [1, 2, 3]);
});

test('only a lamp with a pulse beats, and it never goes dark', () => {
  const glow = buildLampPoints(SPOTS).points.geometry.getAttribute('aGlow');
  assert.ok(glow.getY(0) < 0 && glow.getY(1) === 0.5);
  assert.ok(LAMP_POINTS.pulse.low > 0 && LAMP_POINTS.pulse.pace < 1);
});
