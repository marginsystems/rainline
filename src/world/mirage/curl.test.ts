import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildCurling, CURL, curlShare, hinges, type CurlSpec } from './curl.ts';

const SPEC: CurlSpec = { strips: 4, wide: 2.5, curl: 0.04 };

test('a strip starts and ends at rest and swings a little past its place', () => {
  assert.equal(curlShare(0), 0);
  assert.equal(curlShare(1), 1);
  let most = 0, last = 0;
  for (let phase = 0; phase <= 1; phase += 1 / 90) {
    const share = curlShare(phase);
    assert.ok(Math.abs(share - last) < 0.05, `${phase}`);
    most = Math.max(most, share);
    last = share;
  }
  assert.ok(most > 1 && most <= 1 + CURL.over);
});

test('raised strips meet the curve at every joint and lowered ones lie flat at their full length', () => {
  const up = hinges(SPEC, 1, () => 1), down = hinges(SPEC, 1, () => 0);
  up.forEach(({ baseOut, baseUp, restOut, restUp, sine }, strip) => {
    assert.ok(Math.abs(baseOut - restOut) < 1e-9 && Math.abs(baseUp - restUp) < 1e-9 && sine === 0);
    assert.ok(Math.abs(restUp - SPEC.curl * (strip * SPEC.wide) ** 2 / 2) < 1e-9);
  });
  for (const { baseUp, baseOut, restOut, sag } of down) assert.ok(baseUp === 0 && baseOut >= restOut && sag === SPEC.curl / 2);
});

test('only the sections that move are written, and a raised one comes back to its corners', () => {
  const across = [0, 2.5, 5, 7.5, 10], positions: number[] = [], normals: number[] = [], sections = [0, 1].map(() => ({ shares: [1, 1], nx: 1, nz: 0 }));
  const parts = sections.flatMap((_, section) => across.slice(0, -1).map((from, strip) => {
    for (const x of [from, from + 2.5]) for (const z of [section * 4, section * 4 + 4]) {
      positions.push(x, SPEC.curl * x * x / 2, z);
      normals.push(0, 1, 0);
    }
    return { section, strip, at: (x: number, y: number, z: number) => ({ out: x, up: y, along: z / 4 - section }) };
  }));
  const whole = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  const { geometry, update } = buildCurling(SPEC, sections, whole, parts, parts.map(() => 4)), place = geometry.getAttribute('position');
  assert.equal(update(() => 1), false);
  assert.equal(update((section) => (section === 0 ? 0 : 1)), true);
  for (let i = 0; i < 16; i++) assert.ok(Math.abs(place.getY(i)) < 1e-6, `${i}: ${place.getY(i)}`);
  for (let i = 16; i < 32; i++) assert.ok(Math.abs(place.getY(i) - (positions[i * 3 + 1] ?? 0)) < 1e-6);
  assert.equal(place instanceof THREE.BufferAttribute && place.updateRanges.length, 4);
  assert.equal(update((section) => (section === 0 ? 0 : 1)), false);
  assert.equal(update((section) => (section === 0 ? 0 : 0.5)), true);
  assert.equal(place instanceof THREE.BufferAttribute && place.updateRanges.length, 8, 'the first section still waits for the next drawing');
  update(() => 1);
  for (let i = 0; i < 96; i++) assert.ok(Math.abs((place.array[i] ?? 0) - (positions[i] ?? 0)) < 1e-6);
});
